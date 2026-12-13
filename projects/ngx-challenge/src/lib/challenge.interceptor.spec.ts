import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';

import { ChallengeTokenStore } from './challenge-token.store';
import { provideNgxChallenge } from './challenge.config';
import {
  isChallengeCancelledError,
  isChallengeError,
} from './challenge.errors';
import { challengeInterceptor } from './challenge.interceptor';
import {
  ChallengeRequiredPayload,
  ChallengeTokenResponse,
} from './challenge.models';

const API = 'https://api.test/api/v1';

const challengeRequired: ChallengeRequiredPayload = {
  error_code: 'challenge_required',
  message: 'Verifícate',
  available_types: ['password', 'email'],
  duration_options: ['once_2m', '5m', '10m'],
};

function tokenResponse(
  token: string,
  usesLeft: number | null = null,
): ChallengeTokenResponse {
  return {
    token,
    token_expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
    uses_left: usesLeft,
  };
}

describe('challengeInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;
  let store: ChallengeTokenStore;
  let afterClosed: Subject<ChallengeTokenResponse | undefined>;
  let open: ReturnType<typeof vi.fn>;

  function setup(): void {
    afterClosed = new Subject<ChallengeTokenResponse | undefined>();
    open = vi.fn(() => ({ afterClosed: () => afterClosed.asObservable() }));

    TestBed.configureTestingModule({
      providers: [
        provideNgxChallenge({ apiUrl: `${API}/` }),
        provideHttpClient(withInterceptors([challengeInterceptor])),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: { open } },
      ],
    });

    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
    store = TestBed.inject(ChallengeTokenStore);
  }

  afterEach(() => controller.verify());

  it('opens a single dialog for concurrent 428 and retries every request with the token', () => {
    setup();
    const results: unknown[] = [];

    http.get(`${API}/credentials/1/secrets`).subscribe((r) => results.push(r));
    http.get(`${API}/credentials/2/secrets`).subscribe((r) => results.push(r));

    for (const req of controller.match((r) => r.url.includes('/secrets'))) {
      expect(req.request.headers.has('X-Challenge-Token')).toBe(false);
      req.flush(challengeRequired, {
        status: 428,
        statusText: 'Precondition Required',
      });
    }

    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][1].data).toEqual(challengeRequired);

    afterClosed.next(tokenResponse('tok-1'));
    afterClosed.complete();

    const retries = controller.match((r) => r.url.includes('/secrets'));
    expect(retries).toHaveLength(2);
    for (const retry of retries) {
      expect(retry.request.headers.get('X-Challenge-Token')).toBe('tok-1');
      retry.flush({ ok: true });
    }

    expect(results).toEqual([{ ok: true }, { ok: true }]);
    expect(store.get()).toBe('tok-1');
  });

  it('opens the dialog for a 428 whose body is a Blob (responseType blob downloads)', async () => {
    setup();
    const results: unknown[] = [];

    http
      .get(`${API}/me/wireguard-config`, { responseType: 'blob' })
      .subscribe((r) => results.push(r));
    controller
      .expectOne(`${API}/me/wireguard-config`)
      .flush(
        new Blob([JSON.stringify(challengeRequired)], {
          type: 'application/json',
        }),
        {
          status: 428,
          statusText: 'Precondition Required',
        },
      );

    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0][1].data).toEqual(challengeRequired);

    afterClosed.next(tokenResponse('tok-blob'));
    afterClosed.complete();

    const retry = controller.expectOne(`${API}/me/wireguard-config`);
    expect(retry.request.headers.get('X-Challenge-Token')).toBe('tok-blob');
    retry.flush(new Blob(['[Interface]']));

    expect(results).toHaveLength(1);
  });

  it('attaches a valid token to later API requests but not to other origins', () => {
    setup();
    store.set(tokenResponse('stored'));

    http.get(`${API}/me`).subscribe();
    http.get('https://other.test/data').subscribe();

    expect(
      controller
        .expectOne(`${API}/me`)
        .request.headers.get('X-Challenge-Token'),
    ).toBe('stored');
    expect(
      controller
        .expectOne('https://other.test/data')
        .request.headers.has('X-Challenge-Token'),
    ).toBe(false);
    controller.match(() => true).forEach((r) => r.flush({}));
  });

  it('drops a single-use token after the retried request succeeds', () => {
    setup();
    http.get(`${API}/credentials/1/totp`).subscribe();
    controller
      .expectOne(`${API}/credentials/1/totp`)
      .flush(challengeRequired, { status: 428, statusText: '' });

    afterClosed.next(tokenResponse('once', 1));
    afterClosed.complete();
    controller.expectOne(`${API}/credentials/1/totp`).flush({ code: '123456' });

    expect(store.get()).toBeNull();
  });

  it('propagates a challenge_cancelled error when the dialog is closed without a token', () => {
    setup();
    let error: unknown;

    http
      .get(`${API}/credentials/1/secrets`)
      .subscribe({ error: (e: unknown) => (error = e) });
    controller
      .expectOne(`${API}/credentials/1/secrets`)
      .flush(challengeRequired, { status: 428, statusText: '' });

    afterClosed.next(undefined);
    afterClosed.complete();

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect(isChallengeError(error)).toBe(true);
    expect(isChallengeCancelledError(error)).toBe(true);
    controller.expectNone(`${API}/credentials/1/secrets`);
  });

  it('clears a rejected stored token and asks again', () => {
    setup();
    store.set(tokenResponse('stale'));

    http.get(`${API}/credentials/1/secrets`).subscribe();
    const first = controller.expectOne(`${API}/credentials/1/secrets`);
    expect(first.request.headers.get('X-Challenge-Token')).toBe('stale');
    first.flush(
      { ...challengeRequired, error_code: 'challenge_invalid' },
      { status: 428, statusText: '' },
    );

    expect(open).toHaveBeenCalledTimes(1);
    expect(store.get()).toBeNull();

    afterClosed.next(tokenResponse('fresh'));
    afterClosed.complete();
    const retry = controller.expectOne(`${API}/credentials/1/secrets`);
    expect(retry.request.headers.get('X-Challenge-Token')).toBe('fresh');
    retry.flush({});
  });

  it('passes through non-challenge errors untouched', () => {
    setup();
    let error: unknown;

    http
      .get(`${API}/credentials/1`)
      .subscribe({ error: (e: unknown) => (error = e) });
    controller
      .expectOne(`${API}/credentials/1`)
      .flush({ message: 'nope' }, { status: 403, statusText: 'Forbidden' });

    expect(open).not.toHaveBeenCalled();
    expect((error as HttpErrorResponse).status).toBe(403);
    expect(isChallengeError(error)).toBe(false);
  });

  it('does not intercept the challenge endpoints themselves', () => {
    setup();
    store.set(tokenResponse('stored'));
    let error: unknown;

    http
      .post(`${API}/user-challenges`, {})
      .subscribe({ error: (e: unknown) => (error = e) });
    const req = controller.expectOne(`${API}/user-challenges`);
    expect(req.request.headers.has('X-Challenge-Token')).toBe(false);
    req.flush(challengeRequired, { status: 428, statusText: '' });

    expect(open).not.toHaveBeenCalled();
    expect((error as HttpErrorResponse).status).toBe(428);
  });
});
