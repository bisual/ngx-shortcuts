import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ChallengeApiService } from './challenge-api.service';
import { provideNgxChallenge } from './challenge.config';

const API = 'https://api.test/api/v1';

describe('ChallengeApiService', () => {
  it('posts the challenge creation and verification bodies as they are', () => {
    TestBed.configureTestingModule({
      providers: [provideNgxChallenge({ apiUrl: API }), provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(ChallengeApiService);
    const controller = TestBed.inject(HttpTestingController);

    api.create({ type: 'email', duration_option: '5m' }).subscribe();
    api.verify(7, { code: '123456' }).subscribe();

    expect(controller.expectOne(`${API}/user-challenges`).request.body).toEqual({ type: 'email', duration_option: '5m' });
    expect(controller.expectOne(`${API}/user-challenges/7/verify`).request.body).toEqual({ code: '123456' });
    controller.verify();
  });
});
