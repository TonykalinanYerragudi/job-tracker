import { signal } from '@angular/core';

import { AuthService } from './auth.service';

// A stand-in for AuthService in component, guard and interceptor tests: no MSAL, no network.
export function createFakeAuth(options: { signedIn?: boolean; name?: string | null } = {}) {
  const fake = {
    isSignedIn: signal(options.signedIn ?? false),
    displayName: signal<string | null>(options.name ?? null),
    sessionExpired: signal(false),
    signInError: signal<string | null>(null),
    signIn: vi.fn(),
    signOut: vi.fn(),
    getApiToken: vi.fn(async () => 'test-token'),
    markSessionExpired: vi.fn(() => fake.sessionExpired.set(true))
  };
  return fake;
}

export type FakeAuth = ReturnType<typeof createFakeAuth>;

export const provideFakeAuth = (fake: FakeAuth) => ({ provide: AuthService, useValue: fake });
