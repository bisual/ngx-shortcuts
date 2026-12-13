import { EnvironmentProviders, InjectionToken, makeEnvironmentProviders } from '@angular/core';

import { ChallengeDurationOption, ChallengeType } from './challenge.models';

export interface NgxChallengeConfig {
  /** Base URL of the API, e.g. `https://api.example.com/api/v1`. Challenge endpoints live under it. */
  apiUrl: string;
  /**
   * Requests whose URL starts with one of these prefixes get the challenge token attached and are
   * watched for 428. Defaults to `[apiUrl]`.
   */
  protectedUrlPrefixes?: string[];
  /** Header used to send the token. Defaults to `X-Challenge-Token`. */
  tokenHeader?: string;
  /** Seconds before a new email code can be requested. Defaults to 60 (backend rate limit 1/min). */
  resendCooldownSeconds?: number;
  /** Width of the dialog. Defaults to `440px`. */
  dialogWidth?: string;
}

export type ResolvedNgxChallengeConfig = Required<NgxChallengeConfig>;

export const NGX_CHALLENGE_CONFIG = new InjectionToken<ResolvedNgxChallengeConfig>('NGX_CHALLENGE_CONFIG');

/** UI texts. Spanish by default; override any of them with `provideNgxChallenge(config, i18n)`. */
export interface NgxChallengeI18n {
  title: string;
  intro: string;
  methodStep: string;
  types: Record<ChallengeType, string>;
  durationStep: string;
  durations: Record<ChallengeDurationOption, string>;
  passwordLabel: string;
  codeLabel: string;
  codeSentTo: string;
  resend: string;
  resendIn: (seconds: number) => string;
  restart: string;
  cancel: string;
  back: string;
  next: string;
  verify: string;
  genericError: string;
  invalidCode: string;
}

export const NGX_CHALLENGE_DEFAULT_I18N: NgxChallengeI18n = {
  title: 'Confirma que eres tú',
  intro: 'Esta acción está protegida. Verifica tu identidad para continuar.',
  methodStep: '¿Cómo quieres verificarte?',
  types: {
    password: 'Contraseña',
    email: 'Código por email',
  },
  durationStep: '¿Durante cuánto tiempo?',
  durations: {
    once_2m: 'Solo esta vez (2 min)',
    '5m': 'No volver a pedir en 5 min',
    '10m': 'No volver a pedir en 10 min',
  },
  passwordLabel: 'Contraseña',
  codeLabel: 'Código de 6 dígitos',
  codeSentTo: 'Te hemos enviado un código por email.',
  resend: 'Reenviar código',
  resendIn: (seconds: number) => `Reenviar código en ${seconds} s`,
  restart: 'Volver a empezar',
  cancel: 'Cancelar',
  back: 'Atrás',
  next: 'Continuar',
  verify: 'Verificar',
  genericError: 'No se ha podido verificar. Inténtalo de nuevo.',
  invalidCode: 'El código debe tener 6 dígitos.',
};

export const NGX_CHALLENGE_I18N = new InjectionToken<NgxChallengeI18n>('NGX_CHALLENGE_I18N', {
  factory: () => NGX_CHALLENGE_DEFAULT_I18N,
});

export function resolveNgxChallengeConfig(config: NgxChallengeConfig): ResolvedNgxChallengeConfig {
  const apiUrl = config.apiUrl.replace(/\/+$/, '');

  return {
    apiUrl,
    protectedUrlPrefixes: config.protectedUrlPrefixes ?? [apiUrl],
    tokenHeader: config.tokenHeader ?? 'X-Challenge-Token',
    resendCooldownSeconds: config.resendCooldownSeconds ?? 60,
    dialogWidth: config.dialogWidth ?? '440px',
  };
}

/**
 * Registers the challenge configuration. The interceptor still has to be added to the HTTP client:
 * `provideHttpClient(withInterceptors([challengeInterceptor]))` or the class version with `HTTP_INTERCEPTORS`.
 */
export function provideNgxChallenge(
  config: NgxChallengeConfig,
  i18n: Partial<NgxChallengeI18n> = {},
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: NGX_CHALLENGE_CONFIG, useValue: resolveNgxChallengeConfig(config) },
    { provide: NGX_CHALLENGE_I18N, useValue: { ...NGX_CHALLENGE_DEFAULT_I18N, ...i18n } },
  ]);
}
