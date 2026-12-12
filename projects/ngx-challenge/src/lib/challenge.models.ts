/** Verification method offered by the backend. */
export type ChallengeType = 'password' | 'email';

/** How long a passed challenge is valid (and how many uses it allows). */
export type ChallengeDurationOption = 'once_2m' | '5m' | '10m';

/** `error_code` values of the HTTP 428 payload, plus the client-side cancellation code. */
export type ChallengeErrorCode =
  | 'challenge_required'
  | 'challenge_invalid'
  | 'challenge_expired'
  | 'challenge_cancelled';

/** Payload of the HTTP 428 response returned by a protected endpoint. */
export interface ChallengeRequiredPayload {
  error_code: ChallengeErrorCode;
  message?: string;
  available_types?: ChallengeType[];
  duration_options?: (ChallengeDurationOption | { value: ChallengeDurationOption })[];
}

/** Body of `POST {apiUrl}/user-challenges`. */
export interface CreateChallengeRequest {
  type: ChallengeType;
  duration_option: ChallengeDurationOption;
  cf_turnstile_response?: string;
}

/** Response of `POST {apiUrl}/user-challenges`. */
export interface CreateChallengeResponse {
  id: number | string;
  type: ChallengeType;
  otp_expires_at: string | null;
}

/** Body of `POST {apiUrl}/user-challenges/{id}/verify`. */
export type VerifyChallengeRequest = { password: string } | { code: string };

/** Response of `POST {apiUrl}/user-challenges/{id}/verify`. */
export interface ChallengeTokenResponse {
  token: string;
  token_expires_at: string;
  /** `null` = unlimited uses until expiry. */
  uses_left: number | null;
}

export const ALL_CHALLENGE_TYPES: readonly ChallengeType[] = ['password', 'email'];
export const ALL_CHALLENGE_DURATION_OPTIONS: readonly ChallengeDurationOption[] = ['once_2m', '5m', '10m'];
