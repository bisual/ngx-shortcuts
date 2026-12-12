import { Injectable, signal } from '@angular/core';

import { ChallengeTokenResponse } from './challenge.models';

interface StoredChallengeToken {
  token: string;
  expiresAt: number;
  usesLeft: number | null;
}

/** In-memory store of the current challenge token (never persisted). */
@Injectable({ providedIn: 'root' })
export class ChallengeTokenStore {
  private readonly current = signal<StoredChallengeToken | null>(null);

  set(response: ChallengeTokenResponse): void {
    const expiresAt = Date.parse(response.token_expires_at);
    this.current.set({
      token: response.token,
      expiresAt: Number.isNaN(expiresAt) ? 0 : expiresAt,
      usesLeft: response.uses_left,
    });
  }

  /** Returns the token while it is not expired and has uses left; clears it otherwise. */
  get(now: number = Date.now()): string | null {
    const stored = this.current();
    if (stored === null) {
      return null;
    }
    if (stored.expiresAt <= now || (stored.usesLeft !== null && stored.usesLeft <= 0)) {
      this.current.set(null);
      return null;
    }
    return stored.token;
  }

  /** Records that the backend consumed one use of `token` (a protected request succeeded with it). */
  registerUse(token: string): void {
    const stored = this.current();
    if (stored === null || stored.token !== token || stored.usesLeft === null) {
      return;
    }
    const usesLeft = stored.usesLeft - 1;
    this.current.set(usesLeft <= 0 ? null : { ...stored, usesLeft });
  }

  /** Clears the token, but only if it is still `token` (when given). */
  clear(token?: string): void {
    if (token === undefined || this.current()?.token === token) {
      this.current.set(null);
    }
  }
}
