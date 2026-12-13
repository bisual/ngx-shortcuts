# @bisual/ngx-challenge

Step-up challenge for Angular 22 apps backed by the `laravel-shortcuts` challenge module.

A protected endpoint answers **HTTP 428** with `{ error_code: 'challenge_required' | 'challenge_invalid' | 'challenge_expired', message, available_types, duration_options }`. The interceptor opens one Material dialog (shared by every request that got the 428 at the same time), the user verifies with their password or an email code, and the original requests are retried with the `X-Challenge-Token` header.

## Backend contract

| Call | Body | Response |
|---|---|---|
| `POST {apiUrl}/user-challenges` | `{ type: 'password' \| 'email', duration_option: 'once_2m' \| '5m' \| '10m' }` | `{ id, type, otp_expires_at }` |
| `POST {apiUrl}/user-challenges/{id}/verify` | `{ password }` or `{ code }` | `{ token, token_expires_at, uses_left }` |

There is no captcha step: only password or email code.

## Setup

```ts
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { challengeInterceptor, provideNgxChallenge } from '@bisual/ngx-challenge';

bootstrapApplication(AppComponent, {
  providers: [
    provideNgxChallenge(
      {
        apiUrl: environment.api_url,          // e.g. https://api.example.com/api/v1
      },
      { title: 'Confirm it is you' },          // optional i18n overrides (Spanish by default)
    ),
    // Register it after the interceptors that show error toasts so it sees the 428 first.
    provideHttpClient(withInterceptors([/* …, */ challengeInterceptor])),
  ],
});
```

Class-based registration: `{ provide: HTTP_INTERCEPTORS, useClass: ChallengeInterceptor, multi: true }`.

Skip error toasts for challenge errors (including the user cancelling the dialog):

```ts
if (isChallengeError(error)) { return throwError(() => error); }
```

## Config

| Field | Default | |
|---|---|---|
| `apiUrl` | — | Base URL; challenge endpoints live under it |
| `protectedUrlPrefixes` | `[apiUrl]` | Requests that get the token and are watched for 428 |
| `tokenHeader` | `X-Challenge-Token` | |
| `resendCooldownSeconds` | `60` | Email code resend countdown |
| `dialogWidth` | `440px` | |

The token lives only in memory (`ChallengeTokenStore`), with its expiry and remaining uses.
