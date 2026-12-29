import { AuthError, ServerError } from '@azure/msal-browser';

import { environment as production } from '../../environments/environment.production';
import { environment as docker } from '../../environments/environment.docker';
import { environment as development } from '../../environments/environment';
import { authErrorDetails, logAuthError, sanitizeAuthMessage } from './auth-error-log';

describe('auth error logging', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is on in development and docker builds, off in production', () => {
    expect(development.logAuthErrors).toBe(true);
    expect(docker.logAuthErrors).toBe(true);
    expect(production.logAuthErrors).toBe(false);
  });

  it('reads the MSAL errorCode and the AADSTS code', () => {
    const err = new ServerError('invalid_request', 'corr', 'AADSTS9002326: Cross-origin token redemption is permitted only for the Single-Page Application client-type.');
    expect(authErrorDetails(err)).toMatchObject({ errorCode: 'invalid_request', aadstsCode: 'AADSTS9002326' });
  });

  it('never logs codes, tokens or full URLs', () => {
    const message =
      'Failed for https://localhost:4200/#code=SECRETCODE&state=abc and https://x.ciamlogin.com/t/oauth2/v2.0/token?client_id=1 ' +
      'code=OTHERSECRET id_token: eyJhbGciOi.eyJzdWIiOiIx.c2lnbmF0dXJl';
    const clean = sanitizeAuthMessage(message);
    expect(clean).not.toMatch(/SECRETCODE|OTHERSECRET|eyJ|oauth2|client_id|#code/);
    expect(clean).toContain('https://localhost:4200/[…]');
    expect(clean).toContain('https://x.ciamlogin.com/[…]');
  });

  it('logs one console line when enabled, nothing when disabled', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const err = new AuthError('endpoints_resolution_error', 'corr', 'Could not resolve endpoints.');

    logAuthError('Starting sign-in', err, false);
    expect(spy).not.toHaveBeenCalled();

    logAuthError('Starting sign-in', err, true);
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0][0]).toBe('[auth] Starting sign-in failed: errorCode=endpoints_resolution_error aadsts=none message="Could not resolve endpoints."');
  });
});
