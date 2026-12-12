import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ChallengeApiService } from './challenge-api.service';
import { provideNgxChallenge } from './challenge.config';

const API = 'https://api.test/api/v1';

describe('ChallengeApiService', () => {
  function setup(isElectron: boolean | (() => boolean)): { api: ChallengeApiService; controller: HttpTestingController } {
    TestBed.configureTestingModule({
      providers: [provideNgxChallenge({ apiUrl: API, isElectron }), provideHttpClient(), provideHttpClientTesting()],
    });
    return { api: TestBed.inject(ChallengeApiService), controller: TestBed.inject(HttpTestingController) };
  }

  it('sends X-Client: electron on challenge endpoints when running in Electron', () => {
    const { api, controller } = setup(() => true);

    api.create({ type: 'email', duration_option: '5m' }).subscribe();
    api.verify(7, { code: '123456' }).subscribe();

    const create = controller.expectOne(`${API}/user-challenges`);
    expect(create.request.headers.get('X-Client')).toBe('electron');
    expect(create.request.body).toEqual({ type: 'email', duration_option: '5m' });
    const verify = controller.expectOne(`${API}/user-challenges/7/verify`);
    expect(verify.request.headers.get('X-Client')).toBe('electron');
    expect(verify.request.body).toEqual({ code: '123456' });
    controller.verify();
  });

  it('does not send X-Client on the web', () => {
    const { api, controller } = setup(false);

    api.create({ type: 'password', duration_option: 'once_2m', cf_turnstile_response: 'cf' }).subscribe();

    const create = controller.expectOne(`${API}/user-challenges`);
    expect(create.request.headers.has('X-Client')).toBe(false);
    expect(create.request.body.cf_turnstile_response).toBe('cf');
    controller.verify();
  });
});
