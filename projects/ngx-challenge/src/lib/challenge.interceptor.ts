import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpHandlerFn,
  HttpInterceptor,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, switchMap, tap, throwError } from 'rxjs';

import { ChallengeTokenStore } from './challenge-token.store';
import {
  NGX_CHALLENGE_CONFIG,
  ResolvedNgxChallengeConfig,
} from './challenge.config';
import {
  challengeCancelledError,
  isChallengeRequiredResponse,
  parseBlobChallengeError,
} from './challenge.errors';
import {
  ChallengeCancelledException,
  ChallengeService,
} from './challenge.service';

/**
 * Functional interceptor. Register it **inside** (after) the interceptors that show error toasts,
 * so the 428 is handled here before they see it.
 */
export const challengeInterceptor: HttpInterceptorFn = (req, next) =>
  handleChallenge(
    req,
    next,
    inject(NGX_CHALLENGE_CONFIG),
    inject(ChallengeTokenStore),
    inject(ChallengeService),
  );

/** Class version for apps that still register interceptors with `HTTP_INTERCEPTORS`. */
@Injectable()
export class ChallengeInterceptor implements HttpInterceptor {
  private readonly config = inject(NGX_CHALLENGE_CONFIG);
  private readonly store = inject(ChallengeTokenStore);
  private readonly challenge = inject(ChallengeService);

  intercept(
    req: HttpRequest<unknown>,
    next: HttpHandler,
  ): Observable<HttpEvent<unknown>> {
    return handleChallenge(
      req,
      (r) => next.handle(r),
      this.config,
      this.store,
      this.challenge,
    );
  }
}

function handleChallenge(
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
  config: ResolvedNgxChallengeConfig,
  store: ChallengeTokenStore,
  challenge: ChallengeService,
): Observable<HttpEvent<unknown>> {
  if (
    !isProtectedUrl(req.url, config) ||
    isChallengeEndpoint(req.url, config)
  ) {
    return next(req);
  }

  const token = store.get();
  const outgoing = token === null ? req : withToken(req, token, config);

  return next(outgoing).pipe(
    catchError((raw: unknown) =>
      parseBlobChallengeError(raw).pipe(
        switchMap((err) => {
          if (!isChallengeRequiredResponse(err)) {
            return throwError(() => err);
          }
          if (token !== null) {
            store.clear(token);
          }

          return challenge.resolve(err.error).pipe(
            catchError((reason: unknown) =>
              throwError(() =>
                reason instanceof ChallengeCancelledException
                  ? challengeCancelledError(err)
                  : reason,
              ),
            ),
            switchMap((newToken) =>
              next(withToken(req, newToken, config)).pipe(
                tap({
                  next: (event) => {
                    if (event instanceof HttpResponse) {
                      store.registerUse(newToken);
                    }
                  },
                  error: (retryErr: unknown) => {
                    if (
                      retryErr instanceof HttpErrorResponse &&
                      retryErr.status === 428
                    ) {
                      store.clear(newToken);
                    }
                  },
                }),
              ),
            ),
          );
        }),
      ),
    ),
  );
}

function withToken(
  req: HttpRequest<unknown>,
  token: string,
  config: ResolvedNgxChallengeConfig,
): HttpRequest<unknown> {
  return req.clone({ setHeaders: { [config.tokenHeader]: token } });
}

function isProtectedUrl(
  url: string,
  config: ResolvedNgxChallengeConfig,
): boolean {
  return config.protectedUrlPrefixes.some((prefix) => url.startsWith(prefix));
}

function isChallengeEndpoint(
  url: string,
  config: ResolvedNgxChallengeConfig,
): boolean {
  return url.startsWith(`${config.apiUrl}/user-challenges`);
}
