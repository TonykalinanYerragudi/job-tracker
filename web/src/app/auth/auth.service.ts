import { Location } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { MsalService } from '@azure/msal-angular';
import { AccountInfo, AuthError, BrowserAuthErrorCodes, InteractionRequiredAuthError } from '@azure/msal-browser';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../environments/environment';
import { JobDraftService } from '../jobs/job-draft.service';
import { logAuthError } from './auth-error-log';

// Thrown when no API token can be got without the user signing in again.
export class SessionExpiredError extends Error {
  constructor() {
    super('Your session has expired. Please sign in again.');
    this.name = 'SessionExpiredError';
  }
}

// Where the app may send the user after sign-in: only paths inside this site.
// "//evil.example" or "https://..." would be an open redirect, so they are refused.
export function safeReturnUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return null;
  }
  return value.startsWith('/welcome') ? null : value;
}

// MSAL errors that mean "the saved sign-in can't be renewed quietly; the user must sign in again".
const NEEDS_SIGN_IN_CODES: readonly string[] = [BrowserAuthErrorCodes.noAccountError, BrowserAuthErrorCodes.timedOut];

// The one place the app asks about sign-in. Components read its signals; nothing else calls MSAL.
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly msal = inject(MsalService);
  private readonly location = inject(Location);
  private readonly drafts = inject(JobDraftService);
  private readonly scopes = [environment.auth.apiScope];

  private readonly currentAccount = signal<AccountInfo | null>(null);

  readonly isSignedIn = computed(() => this.currentAccount() !== null);
  // The name from the ID token. It may be missing (depends on the user flow's attributes),
  // so fall back to the sign-in name, and the template falls back to "Signed in".
  readonly displayName = computed(() => {
    const account = this.currentAccount();
    return account?.name?.trim() || account?.username?.trim() || null;
  });
  // True when a token could not be renewed; the header then asks the user to sign in again.
  readonly sessionExpired = signal(false);
  // A readable message when signing in failed (for example, the user cancelled).
  readonly signInError = signal<string | null>(null);

  // Runs once at startup (see msal.ts), before the router shows a page.
  async initialize(): Promise<void> {
    try {
      // If we are coming back from the sign-in page, this reads the response from the URL,
      // swaps the code for tokens (with the PKCE secret), stores them, and clears #code=... from the URL.
      // navigateToLoginRequestUrl: false = don't reload the page; we restore the page ourselves below.
      const result = await firstValueFrom(
        this.msal.handleRedirectObservable({ navigateToLoginRequestUrl: false })
      );
      if (result?.account) {
        this.msal.instance.setActiveAccount(result.account);
        // `state` carries the page the user wanted before signing in. Replace the URL now, so the
        // router's first navigation goes straight there.
        const returnUrl = safeReturnUrl(result.state);
        if (returnUrl) {
          this.location.replaceState(returnUrl);
        }
      }
    } catch (err) {
      logAuthError('Finishing sign-in (handleRedirectPromise)', err);
      this.signInError.set(describeSignInError(err));
    }
    this.refreshAccount();
  }

  // Sends the whole page to the Entra sign-in page. It comes back to the site's origin.
  signIn(returnUrl = '/jobs'): void {
    this.signInError.set(null);
    this.msal
      .loginRedirect({ scopes: this.scopes, state: safeReturnUrl(returnUrl) ?? '/jobs' })
      .subscribe({
        error: err => {
          logAuthError('Starting sign-in (loginRedirect)', err);
          this.signInError.set(describeSignInError(err));
        }
      });
  }

  // Clears this tab's tokens and signs out at Entra, then comes back to the site.
  // The screen switches to signed-out right away (the jobs list shows the samples again), and any
  // unsaved form values are forgotten, before the browser leaves for the sign-out page.
  signOut(): void {
    this.drafts.clear();
    this.currentAccount.set(null);
    this.sessionExpired.set(false);
    this.msal
      .logoutRedirect({ account: this.msal.instance.getActiveAccount() })
      .subscribe({
        error: err => {
          logAuthError('Signing out (logoutRedirect)', err);
          this.refreshAccount();
        }
      });
  }

  // An access token for our API. MSAL returns the cached one, or renews it silently with the refresh token.
  // If it can't, the user must sign in again: we raise the flag and throw SessionExpiredError.
  async getApiToken(): Promise<string> {
    const account = this.msal.instance.getActiveAccount();
    if (!account) {
      this.markSessionExpired();
      throw new SessionExpiredError();
    }
    try {
      const result = await firstValueFrom(this.msal.acquireTokenSilent({ scopes: this.scopes, account }));
      return result.accessToken;
    } catch (err) {
      logAuthError('Getting an API token (acquireTokenSilent)', err);
      if (err instanceof InteractionRequiredAuthError || (err instanceof AuthError && NEEDS_SIGN_IN_CODES.includes(err.errorCode))) {
        this.markSessionExpired();
        throw new SessionExpiredError();
      }
      throw err;
    }
  }

  markSessionExpired(): void {
    this.sessionExpired.set(true);
  }

  private refreshAccount(): void {
    const instance = this.msal.instance;
    const account = instance.getActiveAccount() ?? instance.getAllAccounts()[0] ?? null;
    if (account && !instance.getActiveAccount()) {
      instance.setActiveAccount(account);
    }
    this.currentAccount.set(account);
  }
}

function describeSignInError(err: unknown): string {
  // AADSTS / server errors carry codes such as "access_denied" when the user cancels.
  if (err instanceof AuthError && err.errorCode === 'access_denied') {
    return 'Sign-in was cancelled.';
  }
  if (err instanceof AuthError && err.errorCode === BrowserAuthErrorCodes.noNetworkConnectivity) {
    return 'Cannot reach the sign-in service. Check your connection and try again.';
  }
  return 'Sign-in failed. Please try again.';
}
