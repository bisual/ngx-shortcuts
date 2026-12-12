# @bisual/ngx-challenge

Step-up challenge for Angular 22 apps backed by the `laravel-shortcuts` challenge module.

A protected endpoint answers **HTTP 428** with `{ error_code: 'challenge_required' | 'challenge_invalid' | 'challenge_expired', message, available_types, duration_options }`. The interceptor opens one Material dialog (shared by every request that got the 428 at the same time), the user verifies with their password or an email code, and the original requests are retried with the `X-Challenge-Token` header.

## Backend contract

| Call | Body | Response |
|---|---|---|
| `POST {apiUrl}/user-challenges` | `{ type: 'password' \| 'email', duration_option: 'once_2m' \| '5m' \| '10m', cf_turnstile_response? }` | `{ id, type, otp_expires_at }` |
| `POST {apiUrl}/user-challenges/{id}/verify` | `{ password }` or `{ code }` | `{ token, token_expires_at, uses_left }` |

In Electron (`isElectron`) the captcha step is skipped and both calls send `X-Client: electron`.

## Setup

```ts
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { challengeInterceptor, provideNgxChallenge } from '@bisual/ngx-challenge';

bootstrapApplication(AppComponent, {
  providers: [
    provideNgxChallenge(
      {
        apiUrl: environment.api_url,          // e.g. https://api.example.com/api/v1
        captcha: TurnstileComponent,           // optional; must expose `resolved = output<string>()`
        isElectron: () => platform.isElectronApp(),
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

### Captcha slot

`captcha` is any standalone component with an output `resolved` that emits the captcha token (and optionally `expired`). The dialog creates it with `ViewContainerRef.createComponent` and sends the token as `cf_turnstile_response`. Without `captcha` (or in Electron) the step is skipped.

## Config

| Field | Default | |
|---|---|---|
| `apiUrl` | — | Base URL; challenge endpoints live under it |
| `protectedUrlPrefixes` | `[apiUrl]` | Requests that get the token and are watched for 428 |
| `captcha` | `null` | Captcha component |
| `isElectron` | `false` | Boolean or function |
| `tokenHeader` | `X-Challenge-Token` | |
| `resendCooldownSeconds` | `60` | Email code resend countdown |
| `dialogWidth` | `440px` | |

The token lives only in memory (`ChallengeTokenStore`), with its expiry and remaining uses.
