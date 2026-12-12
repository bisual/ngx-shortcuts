import { HttpErrorResponse } from '@angular/common/http';

import { ChallengeRequiredPayload } from './challenge.models';

/** True when `err` is a challenge error (428 from the backend or the client-side cancellation). */
export function isChallengeError(err: unknown): boolean {
  if (err instanceof HttpErrorResponse) {
    return err.status === 428 && hasChallengeErrorCode(err.error);
  }
  return hasChallengeErrorCode(err);
}

/** True when the user closed the challenge dialog without verifying. */
export function isChallengeCancelledError(err: unknown): boolean {
  const payload = err instanceof HttpErrorResponse ? err.error : err;
  return isRecord(payload) && payload['error_code'] === 'challenge_cancelled';
}

/** True for the 428 payload that should open the challenge dialog. */
export function isChallengeRequiredResponse(err: unknown): err is HttpErrorResponse & { error: ChallengeRequiredPayload } {
  return (
    err instanceof HttpErrorResponse &&
    err.status === 428 &&
    hasChallengeErrorCode(err.error) &&
    (err.error as ChallengeRequiredPayload).error_code !== 'challenge_cancelled'
  );
}

/** Builds the error propagated to the caller when the user cancels the dialog. */
export function challengeCancelledError(original: HttpErrorResponse): HttpErrorResponse {
  return new HttpErrorResponse({
    error: { error_code: 'challenge_cancelled', message: 'Challenge cancelled by the user.' },
    headers: original.headers,
    status: 428,
    statusText: original.statusText,
    url: original.url ?? undefined,
  });
}

function hasChallengeErrorCode(payload: unknown): boolean {
  return isRecord(payload) && typeof payload['error_code'] === 'string' && payload['error_code'].startsWith('challenge_');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
