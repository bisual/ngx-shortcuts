import { TestBed } from '@angular/core/testing';

import { ChallengeTokenStore } from './challenge-token.store';

describe('ChallengeTokenStore', () => {
  let store: ChallengeTokenStore;
  const now = Date.parse('2026-12-12T10:00:00Z');

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(ChallengeTokenStore);
  });

  it('returns null when empty', () => {
    expect(store.get(now)).toBeNull();
  });

  it('returns the token until it expires', () => {
    store.set({ token: 'abc', token_expires_at: '2026-12-12T10:05:00Z', uses_left: null });

    expect(store.get(now)).toBe('abc');
    expect(store.get(Date.parse('2026-12-12T10:04:59Z'))).toBe('abc');
    expect(store.get(Date.parse('2026-12-12T10:05:00Z'))).toBeNull();
    // Once expired it is cleared.
    expect(store.get(now)).toBeNull();
  });

  it('drops a single-use token after one registered use', () => {
    store.set({ token: 'once', token_expires_at: '2026-12-12T10:02:00Z', uses_left: 1 });

    store.registerUse('once');

    expect(store.get(now)).toBeNull();
  });

  it('decrements uses and ignores uses of other tokens', () => {
    store.set({ token: 't', token_expires_at: '2026-12-12T10:02:00Z', uses_left: 2 });

    store.registerUse('other');
    store.registerUse('t');
    expect(store.get(now)).toBe('t');

    store.registerUse('t');
    expect(store.get(now)).toBeNull();
  });

  it('keeps an unlimited token after uses', () => {
    store.set({ token: 'u', token_expires_at: '2026-12-12T10:10:00Z', uses_left: null });

    store.registerUse('u');
    store.registerUse('u');

    expect(store.get(now)).toBe('u');
  });

  it('clears only the matching token when one is given', () => {
    store.set({ token: 'a', token_expires_at: '2026-12-12T10:10:00Z', uses_left: null });

    store.clear('b');
    expect(store.get(now)).toBe('a');

    store.clear('a');
    expect(store.get(now)).toBeNull();
  });

  it('treats an unparseable expiry as expired', () => {
    store.set({ token: 'x', token_expires_at: 'not-a-date', uses_left: null });

    expect(store.get(now)).toBeNull();
  });
});
