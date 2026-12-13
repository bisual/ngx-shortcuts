import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { finalize } from 'rxjs';

import { ChallengeApiService } from './challenge-api.service';
import { isElectronClient, NGX_CHALLENGE_CONFIG, NGX_CHALLENGE_I18N } from './challenge.config';
import {
  ALL_CHALLENGE_DURATION_OPTIONS,
  ALL_CHALLENGE_TYPES,
  ChallengeDurationOption,
  ChallengeRequiredPayload,
  ChallengeTokenResponse,
  ChallengeType,
  CreateChallengeResponse,
} from './challenge.models';

type ChallengeStep = 'method' | 'duration' | 'captcha' | 'secret';

const CODE_PATTERN = /^\d{6}$/;

/**
 * Dialog that walks the user through method → duration → captcha → password/code.
 * Closes with the `ChallengeTokenResponse` on success and with `undefined` on cancel.
 */
@Component({
  selector: 'ngx-challenge-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  styles: `
    .ngx-challenge-intro { margin: 0 0 16px; }
    .ngx-challenge-step-title { margin: 0 0 12px; font-weight: 500; }
    .ngx-challenge-toggle { display: flex; flex-wrap: wrap; }
    .ngx-challenge-toggle mat-button-toggle { flex: 1 1 auto; }
    .ngx-challenge-duration { flex-direction: column; width: 100%; }
    .ngx-challenge-field { width: 100%; }
    .ngx-challenge-error { color: var(--mat-sys-error, #b3261e); margin: 4px 0 0; }
    .ngx-challenge-hint { margin: 0 0 12px; }
    .ngx-challenge-captcha { display: flex; justify-content: center; min-height: 65px; }
    .ngx-challenge-resend { margin-top: 4px; }
  `,
  template: `
    <h2 mat-dialog-title>{{ i18n.title }}</h2>

    <mat-dialog-content>
      <p class="ngx-challenge-intro">{{ data.message || i18n.intro }}</p>

      @switch (step()) {
        @case ('method') {
          <p class="ngx-challenge-step-title">{{ i18n.methodStep }}</p>
          <mat-button-toggle-group
            class="ngx-challenge-toggle"
            [value]="type()"
            (change)="type.set($event.value)"
            [attr.aria-label]="i18n.methodStep"
          >
            @for (option of availableTypes(); track option) {
              <mat-button-toggle [value]="option">{{ i18n.types[option] }}</mat-button-toggle>
            }
          </mat-button-toggle-group>
        }
        @case ('duration') {
          <p class="ngx-challenge-step-title">{{ i18n.durationStep }}</p>
          <mat-button-toggle-group
            class="ngx-challenge-toggle ngx-challenge-duration"
            vertical
            [value]="duration()"
            (change)="duration.set($event.value)"
            [attr.aria-label]="i18n.durationStep"
          >
            @for (option of durationOptions(); track option) {
              <mat-button-toggle [value]="option">{{ i18n.durations[option] }}</mat-button-toggle>
            }
          </mat-button-toggle-group>
        }
        @case ('captcha') {
          <p class="ngx-challenge-step-title">{{ i18n.captchaStep }}</p>
          <div class="ngx-challenge-captcha">
            <ng-container #captchaHost />
          </div>
        }
        @case ('secret') {
          @if (type() === 'password') {
            <mat-form-field class="ngx-challenge-field" appearance="outline">
              <mat-label>{{ i18n.passwordLabel }}</mat-label>
              <input
                matInput
                #secretInput
                cdkFocusInitial
                type="password"
                autocomplete="current-password"
                [value]="secret()"
                (input)="secret.set($any($event.target).value)"
                (keydown.enter)="verify()"
              />
            </mat-form-field>
          } @else {
            <p class="ngx-challenge-hint">{{ i18n.codeSentTo }}</p>
            <mat-form-field class="ngx-challenge-field" appearance="outline">
              <mat-label>{{ i18n.codeLabel }}</mat-label>
              <input
                matInput
                #secretInput
                cdkFocusInitial
                inputmode="numeric"
                autocomplete="one-time-code"
                maxlength="6"
                [value]="secret()"
                (input)="secret.set($any($event.target).value)"
                (keydown.enter)="verify()"
              />
            </mat-form-field>
            <button
              mat-button
              type="button"
              class="ngx-challenge-resend"
              [disabled]="resendIn() > 0 || loading()"
              (click)="resend()"
            >
              {{ resendIn() > 0 ? i18n.resendIn(resendIn()) : i18n.resend }}
            </button>
          }
        }
      }

      @if (error(); as message) {
        <p class="ngx-challenge-error" role="alert">{{ message }}</p>
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="cancel()">{{ i18n.cancel }}</button>
      @if (failed()) {
        <button mat-flat-button type="button" (click)="restart()">{{ i18n.restart }}</button>
      } @else {
        @if (canGoBack()) {
          <button mat-button type="button" [disabled]="loading()" (click)="back()">{{ i18n.back }}</button>
        }
        @if (step() === 'secret') {
          <button mat-flat-button type="button" [disabled]="!canVerify() || loading()" (click)="verify()">
            @if (loading()) {
              <mat-spinner diameter="18" />
            } @else {
              {{ i18n.verify }}
            }
          </button>
        } @else if (step() !== 'captcha') {
          <button mat-stroked-button color="accent" type="button" [disabled]="!canContinue() || loading()" (click)="next()">
            @if (loading()) {
              <mat-spinner diameter="18" />
            } @else {
              {{ i18n.next }}
            }
          </button>
        }
      }
    </mat-dialog-actions>
  `,
})
export class ChallengeDialogComponent {
  protected readonly data = inject<ChallengeRequiredPayload>(MAT_DIALOG_DATA);
  protected readonly i18n = inject(NGX_CHALLENGE_I18N);
  private readonly config = inject(NGX_CHALLENGE_CONFIG);
  private readonly api = inject(ChallengeApiService);
  private readonly dialogRef = inject<MatDialogRef<ChallengeDialogComponent, ChallengeTokenResponse | undefined>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly captchaHost = viewChild('captchaHost', { read: ViewContainerRef });
  private readonly secretInput = viewChild<ElementRef<HTMLInputElement>>('secretInput');

  protected readonly availableTypes = computed<ChallengeType[]>(() => {
    const types = (this.data.available_types ?? []).filter((t) => ALL_CHALLENGE_TYPES.includes(t));
    return types.length > 0 ? types : [...ALL_CHALLENGE_TYPES];
  });

  protected readonly durationOptions = computed<ChallengeDurationOption[]>(() => {
    const options = (this.data.duration_options ?? [])
      .map((o) => (typeof o === 'string' ? o : o.value))
      .filter((o) => ALL_CHALLENGE_DURATION_OPTIONS.includes(o));
    return options.length > 0 ? options : [...ALL_CHALLENGE_DURATION_OPTIONS];
  });

  private readonly useCaptcha = this.config.captcha !== null && !isElectronClient(this.config);

  protected readonly step = signal<ChallengeStep>(this.availableTypes().length > 1 ? 'method' : 'duration');
  protected readonly type = signal<ChallengeType>(this.availableTypes()[0]);
  protected readonly duration = signal<ChallengeDurationOption>(this.durationOptions()[0]);
  protected readonly secret = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The challenge can no longer be verified (too many attempts, expired…): the user must restart. */
  protected readonly failed = signal(false);
  protected readonly resendIn = signal(0);

  private readonly challenge = signal<CreateChallengeResponse | null>(null);
  private readonly captchaToken = signal<string | null>(null);
  private resendTimer: ReturnType<typeof setInterval> | null = null;

  protected readonly canContinue = computed(() => {
    switch (this.step()) {
      case 'method':
        return this.availableTypes().includes(this.type());
      case 'duration':
        return this.durationOptions().includes(this.duration());
      default:
        return false;
    }
  });

  protected readonly canVerify = computed(() =>
    this.type() === 'password' ? this.secret().length > 0 : CODE_PATTERN.test(this.secret().trim()),
  );

  protected readonly canGoBack = computed(() => {
    const step = this.step();
    if (step === 'method') {
      return false;
    }
    if (step === 'duration') {
      return this.availableTypes().length > 1;
    }
    return true;
  });

  constructor() {
    effect(() => {
      const host = this.captchaHost();
      if (host === undefined || this.step() !== 'captcha' || this.config.captcha === null) {
        return;
      }
      host.clear();
      const ref = host.createComponent(this.config.captcha);
      ref.instance.resolved.subscribe((token: string) => {
        this.captchaToken.set(token);
        this.createChallenge();
      });
      ref.instance.expired?.subscribe(() => this.captchaToken.set(null));
    });

    // cdkFocusInitial only applies when the dialog opens; later steps focus the input explicitly.
    effect(() => {
      this.secretInput()?.nativeElement.focus();
    });

    this.destroyRef.onDestroy(() => this.stopResendTimer());
  }

  protected next(): void {
    this.error.set(null);
    if (this.step() === 'method') {
      this.step.set('duration');
      return;
    }
    if (this.step() === 'duration') {
      this.startCreation();
    }
  }

  protected back(): void {
    this.error.set(null);
    switch (this.step()) {
      case 'duration':
        this.step.set('method');
        break;
      case 'captcha':
        this.step.set('duration');
        break;
      case 'secret':
        this.secret.set('');
        this.challenge.set(null);
        this.step.set('duration');
        break;
    }
  }

  protected verify(): void {
    const challenge = this.challenge();
    if (challenge === null || !this.canVerify() || this.loading()) {
      return;
    }
    const value = this.secret().trim();
    const body = this.type() === 'password' ? { password: this.secret() } : { code: value };

    this.loading.set(true);
    this.error.set(null);
    this.api
      .verify(challenge.id, body)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => this.dialogRef.close(result),
        error: (err: unknown) => {
          this.error.set(this.messageOf(err));
          // 404/410/409 or an explicit failed status mean the challenge is gone: start over.
          if (err instanceof HttpErrorResponse && [404, 409, 410].includes(err.status)) {
            this.failed.set(true);
          }
          if (err instanceof HttpErrorResponse && (err.error as { status?: string } | null)?.status === 'failed') {
            this.failed.set(true);
          }
        },
      });
  }

  protected resend(): void {
    if (this.resendIn() > 0) {
      return;
    }
    this.secret.set('');
    this.startCreation();
  }

  protected restart(): void {
    this.failed.set(false);
    this.error.set(null);
    this.secret.set('');
    this.challenge.set(null);
    this.captchaToken.set(null);
    this.step.set(this.availableTypes().length > 1 ? 'method' : 'duration');
  }

  protected cancel(): void {
    this.dialogRef.close(undefined);
  }

  private startCreation(): void {
    if (this.useCaptcha) {
      this.captchaToken.set(null);
      this.step.set('captcha');
      return;
    }
    this.createChallenge();
  }

  private createChallenge(): void {
    if (this.loading()) {
      return;
    }
    const captcha = this.captchaToken();
    this.loading.set(true);
    this.error.set(null);
    this.api
      .create({
        type: this.type(),
        duration_option: this.duration(),
        ...(captcha !== null ? { cf_turnstile_response: captcha } : {}),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (challenge) => {
          this.challenge.set(challenge);
          this.secret.set('');
          this.step.set('secret');
          if (this.type() === 'email') {
            this.startResendTimer();
          }
        },
        error: (err: unknown) => {
          this.error.set(this.messageOf(err));
          this.captchaToken.set(null);
          if (this.step() === 'captcha') {
            // Captcha tokens are single use: render a fresh widget.
            this.step.set('duration');
          }
        },
      });
  }

  private startResendTimer(): void {
    this.stopResendTimer();
    this.resendIn.set(this.config.resendCooldownSeconds);
    this.resendTimer = setInterval(() => {
      const left = this.resendIn() - 1;
      this.resendIn.set(Math.max(left, 0));
      if (left <= 0) {
        this.stopResendTimer();
      }
    }, 1000);
  }

  private stopResendTimer(): void {
    if (this.resendTimer !== null) {
      clearInterval(this.resendTimer);
      this.resendTimer = null;
    }
  }

  private messageOf(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const payload = err.error as { message?: unknown; errors?: Record<string, unknown> } | null;
      const firstValidation = payload?.errors ? Object.values(payload.errors).flat()[0] : undefined;
      if (typeof firstValidation === 'string') {
        return firstValidation;
      }
      if (typeof payload?.message === 'string' && payload.message !== '') {
        return payload.message;
      }
    }
    return this.i18n.genericError;
  }
}
