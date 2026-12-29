import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MsalService } from '@azure/msal-angular';
import { AccountInfo, InteractionRequiredAuthError } from '@azure/msal-browser';
import { of, throwError } from 'rxjs';

import { JobDraftService } from '../jobs/job-draft.service';
import { AuthService, SessionExpiredError, safeReturnUrl } from './auth.service';

const account = { homeAccountId: 'h', localAccountId: 'l', environment: 'e', tenantId: 't', username: 'ada@example.com', name: 'Ada' } as AccountInfo;

function setup(options: { accounts?: AccountInfo[]; redirectResult?: unknown; silent?: () => unknown } = {}) {
  let active: AccountInfo | null = null;
  const msal = {
    instance: {
      getActiveAccount: () => active,
      setActiveAccount: (a: AccountInfo | null) => (active = a),
      getAllAccounts: () => options.accounts ?? []
    },
    handleRedirectObservable: vi.fn(() => of(options.redirectResult ?? null)),
    acquireTokenSilent: vi.fn(() => (options.silent ? options.silent() : of({ accessToken: 'abc' }))),
    loginRedirect: vi.fn(() => of(undefined)),
    logoutRedirect: vi.fn(() => of(undefined))
  };
  const location = { replaceState: vi.fn() };
  TestBed.configureTestingModule({
    providers: [{ provide: MsalService, useValue: msal }, { provide: Location, useValue: location }]
  });
  return { auth: TestBed.inject(AuthService), msal, location };
}

describe('AuthService', () => {
  it('is signed out when there is no account', async () => {
    const { auth } = setup();
    await auth.initialize();
    expect(auth.isSignedIn()).toBe(false);
  });

  it('restores the account after a page refresh (from sessionStorage, via MSAL)', async () => {
    const { auth } = setup({ accounts: [account] });
    await auth.initialize();
    expect(auth.isSignedIn()).toBe(true);
    expect(auth.displayName()).toBe('Ada');
  });

  it('falls back to the username, then null, when the name is missing', async () => {
    const noName = setup({ accounts: [{ ...account, name: undefined }] });
    await noName.auth.initialize();
    expect(noName.auth.displayName()).toBe('ada@example.com');

    TestBed.resetTestingModule();
    const nothing = setup({ accounts: [{ ...account, name: '', username: '' }] });
    await nothing.auth.initialize();
    expect(nothing.auth.displayName()).toBeNull();
  });

  it('returning from sign-in: goes back to the page the user wanted', async () => {
    const { auth, location } = setup({ redirectResult: { account, state: '/jobs/new' } });
    await auth.initialize();
    expect(auth.isSignedIn()).toBe(true);
    expect(location.replaceState).toHaveBeenCalledWith('/jobs/new');
  });

  it('returning from sign-in: ignores a return URL to another site', async () => {
    const { auth, location } = setup({ redirectResult: { account, state: '//evil.example/x' } });
    await auth.initialize();
    expect(location.replaceState).not.toHaveBeenCalled();
  });

  it('shows a message when finishing sign-in fails', async () => {
    const { auth, msal } = setup();
    msal.handleRedirectObservable.mockReturnValueOnce(throwError(() => new Error('boom')));
    await auth.initialize();
    expect(auth.signInError()).toBe('Sign-in failed. Please try again.');
    expect(auth.isSignedIn()).toBe(false);
  });

  it('signIn() redirects with the API scope and the return page in state', () => {
    const { auth, msal } = setup();
    auth.signIn('/jobs/7/edit');
    expect(msal.loginRedirect).toHaveBeenCalledWith({
      scopes: ['api://d7b1970c-700c-44f4-bd04-da0ebd4c9dcf/Jobs.ReadWrite'],
      state: '/jobs/7/edit'
    });
  });

  it('signOut() clears the saved form values and shows the signed-out state at once', async () => {
    const { auth, msal } = setup({ accounts: [account] });
    await auth.initialize();
    const drafts = TestBed.inject(JobDraftService);
    drafts.save({ jobId: null, values: { company: 'A', role: 'B', status: 'Applied', appliedOn: '2026-12-01', notes: '' } });

    auth.signOut();

    expect(drafts.load(null)).toBeNull();
    expect(auth.isSignedIn()).toBe(false);
    expect(msal.logoutRedirect).toHaveBeenCalledOnce();
  });

  it('getApiToken() returns the access token', async () => {
    const { auth } = setup({ accounts: [account] });
    await auth.initialize();
    await expect(auth.getApiToken()).resolves.toBe('abc');
  });

  it('getApiToken(): when the token cannot be renewed, flags the session as expired', async () => {
    const { auth } = setup({
      accounts: [account],
      silent: () => throwError(() => new InteractionRequiredAuthError('interaction_required', 'test-correlation-id'))
    });
    await auth.initialize();
    await expect(auth.getApiToken()).rejects.toBeInstanceOf(SessionExpiredError);
    expect(auth.sessionExpired()).toBe(true);
  });

  it('getApiToken(): with no account, flags the session as expired', async () => {
    const { auth } = setup();
    await auth.initialize();
    await expect(auth.getApiToken()).rejects.toBeInstanceOf(SessionExpiredError);
    expect(auth.sessionExpired()).toBe(true);
  });
});

describe('safeReturnUrl', () => {
  it.each([
    ['/jobs', '/jobs'],
    ['/jobs/7/edit?x=1', '/jobs/7/edit?x=1'],
    ['//evil.example', null],
    ['https://evil.example', null],
    ['/\\evil.example', null],
    ['/welcome?returnUrl=%2Fjobs', null],
    [undefined, null]
  ])('%s -> %s', (input, expected) => {
    expect(safeReturnUrl(input)).toBe(expected);
  });
});
