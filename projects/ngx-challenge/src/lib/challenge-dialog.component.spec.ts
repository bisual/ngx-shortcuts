import { Component, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';

import { ChallengeApiService } from './challenge-api.service';
import { ChallengeDialogComponent } from './challenge-dialog.component';
import { NgxChallengeConfig, provideNgxChallenge } from './challenge.config';
import { ChallengeRequiredPayload } from './challenge.models';

@Component({ selector: 'test-captcha', template: 'captcha' })
class FakeCaptchaComponent {
  readonly resolved = output<string>();
}

function setup(data: ChallengeRequiredPayload, config: Partial<NgxChallengeConfig> = {}) {
  const api = {
    create: vi.fn(() => of({ id: 9, type: data.available_types?.[0] ?? 'password', otp_expires_at: null })),
    verify: vi.fn(() => of({ token: 'tok', token_expires_at: '2099-01-01T00:00:00Z', uses_left: null })),
  };
  const close = vi.fn();

  TestBed.configureTestingModule({
    imports: [ChallengeDialogComponent],
    providers: [
      provideNgxChallenge({ apiUrl: 'https://api.test', ...config }),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
      { provide: ChallengeApiService, useValue: api },
    ],
  });

  const fixture = TestBed.createComponent(ChallengeDialogComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const click = (label: string) => {
    const button = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
    expect(button, `button "${label}"`).toBeDefined();
    button!.click();
    fixture.detectChanges();
  };

  return { fixture, el, api, close, click };
}

describe('ChallengeDialogComponent', () => {
  it('skips the method step with a single type and verifies the password', () => {
    const { el, api, close, click, fixture } = setup({ error_code: 'challenge_required', available_types: ['password'] });

    expect(el.textContent).toContain('¿Durante cuánto tiempo?');
    click('Continuar');

    expect(api.create).toHaveBeenCalledWith({ type: 'password', duration_option: 'once_2m' });
    const input = el.querySelector('input[type="password"]') as HTMLInputElement;
    input.value = 'secret';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    click('Verificar');

    expect(api.verify).toHaveBeenCalledWith(9, { password: 'secret' });
    expect(close).toHaveBeenCalledWith({ token: 'tok', token_expires_at: '2099-01-01T00:00:00Z', uses_left: null });
  });

  it('shows the captcha step on the web and creates the challenge with its token', () => {
    const { el, api, click, fixture } = setup(
      { error_code: 'challenge_required', available_types: ['email'] },
      { captcha: FakeCaptchaComponent },
    );

    click('Continuar');
    expect(el.textContent).toContain('captcha');
    expect(api.create).not.toHaveBeenCalled();

    const captcha = fixture.debugElement.query((d) => d.componentInstance instanceof FakeCaptchaComponent);
    (captcha.componentInstance as FakeCaptchaComponent).resolved.emit('cf-token');
    fixture.detectChanges();

    expect(api.create).toHaveBeenCalledWith({ type: 'email', duration_option: 'once_2m', cf_turnstile_response: 'cf-token' });
    expect(el.textContent).toContain('Te hemos enviado un código por email.');
  });

  it('skips the captcha in Electron', () => {
    const { el, api, click } = setup(
      { error_code: 'challenge_required', available_types: ['email'] },
      { captcha: FakeCaptchaComponent, isElectron: true },
    );

    click('Continuar');

    expect(el.textContent).not.toContain('captcha');
    expect(api.create).toHaveBeenCalledWith({ type: 'email', duration_option: 'once_2m' });
  });

  it('closes with undefined on cancel', () => {
    const { close, click } = setup({ error_code: 'challenge_required' });

    click('Cancelar');

    expect(close).toHaveBeenCalledWith(undefined);
  });
});
