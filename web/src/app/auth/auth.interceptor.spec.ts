import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../environments/environment';
import { environment as dockerEnvironment } from '../../environments/environment.docker';
import { environment as productionEnvironment } from '../../environments/environment.production';
import { authInterceptor, isApiRequest } from './auth.interceptor';
import { SessionExpiredError } from './auth.service';
import { FakeAuth, createFakeAuth, provideFakeAuth } from './testing';

describe('authInterceptor', () => {
  let auth: FakeAuth;
  let http: HttpClient;
  let backend: HttpTestingController;
  const api = `${environment.apiBaseUrl}/api/jobs`;

  // getApiToken() is async, so the request reaches the backend a moment later.
  const flushMicrotasks = () => new Promise(resolve => setTimeout(resolve));

  beforeEach(() => {
    auth = createFakeAuth({ signedIn: true });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideFakeAuth(auth)
      ]
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('adds "Authorization: Bearer <token>" to requests to our API', async () => {
    http.get(api).subscribe();
    await flushMicrotasks();

    const req = backend.expectOne(api);
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
    req.flush([]);
  });

  for (const url of [
    'https://jobtrackertony01.ciamlogin.com/tenant/oauth2/v2.0/token', // the sign-in service
    'https://example.com/api/jobs', // another site with the same path
    `${environment.apiBaseUrl}/health` // our API host, but not under /api/
  ]) {
    it(`does not add a token to ${url}`, () => {
      http.get(url).subscribe();

      const req = backend.expectOne(url);
      expect(req.request.headers.has('Authorization')).toBe(false);
      expect(auth.getApiToken).not.toHaveBeenCalled();
      req.flush({});
    });
  }

  it('does not send the request when no token can be got, and passes the error on', async () => {
    auth.getApiToken.mockRejectedValueOnce(new SessionExpiredError());
    let error: unknown;
    http.get(api).subscribe({ error: e => (error = e) });
    await flushMicrotasks();

    backend.expectNone(api);
    expect(error).toBeInstanceOf(SessionExpiredError);
  });

  it('asks the user to sign in again when the API answers 401', async () => {
    let error: HttpErrorResponse | undefined;
    http.get(api).subscribe({ error: e => (error = e) });
    await flushMicrotasks();

    backend.expectOne(api).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(error?.status).toBe(401);
    expect(auth.markSessionExpired).toHaveBeenCalledOnce();
  });

  it('does not treat 403 as an expired session', async () => {
    http.get(api).subscribe({ error: () => undefined });
    await flushMicrotasks();

    backend.expectOne(api).flush(null, { status: 403, statusText: 'Forbidden' });
    expect(auth.markSessionExpired).not.toHaveBeenCalled();
  });
});

describe('isApiRequest in each build', () => {
  const builds = {
    local: environment.apiBaseUrl,
    docker: dockerEnvironment.apiBaseUrl,
    production: productionEnvironment.apiBaseUrl
  };

  for (const [name, base] of Object.entries(builds)) {
    it(`${name}: matches ${base}/api/... only`, () => {
      const { protocol, hostname } = new URL(base);
      expect(isApiRequest(`${base}/api/jobs`, base)).toBe(true);
      expect(isApiRequest(`${base}/api/jobs/7`, base)).toBe(true);
      expect(isApiRequest(`${base}/health`, base)).toBe(false);
      expect(isApiRequest(`${base}/apix`, base)).toBe(false);
      expect(isApiRequest(`${protocol}//${hostname}.evil.example/api/jobs`, base)).toBe(false); // look-alike host
      expect(isApiRequest(`${base.replace(/^http(s?):/, (_m, s) => (s ? 'http:' : 'https:'))}/api/jobs`, base)).toBe(false); // other scheme
      expect(isApiRequest('https://jobtrackertony01.ciamlogin.com/api/jobs', base)).toBe(false);
    });
  }

  it('the three builds point at different APIs (sanity check)', () => {
    expect(new Set(Object.values(builds)).size).toBe(3);
  });
});
