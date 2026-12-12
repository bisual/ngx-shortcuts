import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { finalize, map, Observable, shareReplay } from 'rxjs';

import { ChallengeDialogComponent } from './challenge-dialog.component';
import { ChallengeTokenStore } from './challenge-token.store';
import { NGX_CHALLENGE_CONFIG } from './challenge.config';
import { ChallengeRequiredPayload, ChallengeTokenResponse } from './challenge.models';

/** Thrown (inside the stream) when the user closes the dialog without verifying. */
export class ChallengeCancelledException extends Error {
  readonly error_code = 'challenge_cancelled';

  constructor() {
    super('Challenge cancelled by the user.');
  }
}

/**
 * Opens the challenge dialog. Concurrent calls share the same dialog and receive the same token.
 */
@Injectable({ providedIn: 'root' })
export class ChallengeService {
  private readonly dialog = inject(MatDialog);
  private readonly store = inject(ChallengeTokenStore);
  private readonly config = inject(NGX_CHALLENGE_CONFIG);

  private pending: Observable<string> | null = null;

  /** Emits the new token once the user passes the challenge; errors with `ChallengeCancelledException` on cancel. */
  resolve(payload: ChallengeRequiredPayload): Observable<string> {
    if (this.pending !== null) {
      return this.pending;
    }

    const ref = this.dialog.open<ChallengeDialogComponent, ChallengeRequiredPayload, ChallengeTokenResponse | undefined>(
      ChallengeDialogComponent,
      {
        data: payload,
        width: this.config.dialogWidth,
        maxWidth: '95vw',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
      },
    );

    this.pending = ref.afterClosed().pipe(
      map((result) => {
        if (!result) {
          throw new ChallengeCancelledException();
        }
        this.store.set(result);
        return result.token;
      }),
      finalize(() => {
        this.pending = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    return this.pending;
  }
}
