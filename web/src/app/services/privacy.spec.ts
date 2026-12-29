import { HttpErrorResponse } from '@angular/common/http';
import { ITelemetryItem } from '@microsoft/applicationinsights-web';

import { SessionExpiredError } from '../auth/auth.service';
import { describeError } from './api-errors';
import { redactAuthData, scrubTelemetry } from './telemetry';

describe('telemetry scrubbing', () => {
  it('redacts sign-in data in URLs', () => {
    expect(redactAuthData('https://site/#code=abc.def&client_info=xyz&state=s1')).toBe(
      'https://site/#code=[redacted]&client_info=[redacted]&state=[redacted]'
    );
    expect(redactAuthData('/jobs?id_token=a&page=2')).toBe('/jobs?id_token=[redacted]&page=2');
    expect(redactAuthData('/jobs/7/edit')).toBe('/jobs/7/edit');
  });

  it('scrubs page view URIs and drops sign-in service calls', () => {
    const pageView = { name: 'x', baseData: { uri: '/#code=secret', refUri: 'https://a/?access_token=t' } } as ITelemetryItem;
    expect(scrubTelemetry(pageView)).toBe(true);
    expect(pageView.baseData).toEqual({ uri: '/#code=[redacted]', refUri: 'https://a/?access_token=[redacted]' });

    const tokenCall = { name: 'x', baseData: { target: 'jobtrackertony01.ciamlogin.com' } } as ITelemetryItem;
    expect(scrubTelemetry(tokenCall)).toBe(false);
  });
});

describe('describeError for sign-in problems', () => {
  it('401 asks the user to sign in again', () => {
    expect(describeError(new HttpErrorResponse({ status: 401 }))).toContain('Sign in again');
  });

  it("403 says the account doesn't have permission", () => {
    expect(describeError(new HttpErrorResponse({ status: 403 }))).toContain("doesn't have permission");
  });

  it('an expired session says so', () => {
    expect(describeError(new SessionExpiredError())).toContain('session has expired');
  });
});
