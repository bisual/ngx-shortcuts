import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { NGX_CHALLENGE_CONFIG } from './challenge.config';
import {
  ChallengeTokenResponse,
  CreateChallengeRequest,
  CreateChallengeResponse,
  VerifyChallengeRequest,
} from './challenge.models';

@Injectable({ providedIn: 'root' })
export class ChallengeApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(NGX_CHALLENGE_CONFIG);

  create(body: CreateChallengeRequest): Observable<CreateChallengeResponse> {
    return this.http.post<CreateChallengeResponse>(`${this.config.apiUrl}/user-challenges`, body);
  }

  verify(id: number | string, body: VerifyChallengeRequest): Observable<ChallengeTokenResponse> {
    return this.http.post<ChallengeTokenResponse>(`${this.config.apiUrl}/user-challenges/${id}/verify`, body);
  }
}
