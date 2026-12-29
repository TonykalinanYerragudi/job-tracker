import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from '../app.routes';
import { authGuard, signedOutGuard } from './auth.guard';
import { FakeAuth, createFakeAuth, provideFakeAuth } from './testing';

describe('authGuard', () => {
  let auth: FakeAuth;

  function setup(signedIn: boolean) {
    auth = createFakeAuth({ signedIn });
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideFakeAuth(auth), provideHttpClient(), provideHttpClientTesting()]
    });
  }

  const runGuard = (url: string) =>
    TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot)
    );

  it('lets a signed-in user through', () => {
    setup(true);
    expect(runGuard('/jobs')).toBe(true);
  });

  it('sends a signed-out visitor to the welcome page, remembering the page they wanted', () => {
    setup(false);
    const result = runGuard('/jobs/new');
    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/welcome?returnUrl=%2Fjobs%2Fnew');
  });

  it('guards every jobs page', () => {
    const jobs = routes.find(r => r.path === 'jobs');
    expect(jobs?.canActivateChild).toEqual([authGuard]);
    expect(jobs?.children?.map(c => c.path)).toEqual(['', 'new', ':id/edit']);
  });

  for (const url of ['/jobs', '/jobs/new', '/jobs/7/edit', '/', '/anything']) {
    it(`signed out: opening ${url} shows the welcome page`, async () => {
      setup(false);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(url);
      expect(TestBed.inject(Router).url).toMatch(/^\/welcome\?returnUrl=/);
      expect(harness.routeNativeElement?.textContent).toContain('Sign in');
    });
  }

  it('signed in: opening a jobs page works', async () => {
    setup(true);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/jobs/new');
    expect(TestBed.inject(Router).url).toBe('/jobs/new');
  });
});

describe('signedOutGuard', () => {
  it('sends a signed-in user from the welcome page to their jobs', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideFakeAuth(createFakeAuth({ signedIn: true }))]
    });
    const result = TestBed.runInInjectionContext(() =>
      signedOutGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)
    );
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/jobs');
  });

  it('lets a signed-out visitor see the welcome page', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideFakeAuth(createFakeAuth({ signedIn: false }))]
    });
    const result = TestBed.runInInjectionContext(() =>
      signedOutGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)
    );
    expect(result).toBe(true);
  });
});
