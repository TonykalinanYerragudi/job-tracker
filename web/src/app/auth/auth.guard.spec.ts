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

  it('guards only the edit page: the list and Add job are open to visitors', () => {
    const children = routes.find(r => r.path === 'jobs')?.children ?? [];
    const guarded = Object.fromEntries(children.map(c => [c.path, c.canActivate ?? []]));
    expect(guarded).toEqual({ '': [], new: [], ':id/edit': [authGuard] });
  });

  for (const [url, expected] of [
    ['/jobs', '/jobs'],
    ['/jobs/new', '/jobs/new'],
    ['/', '/jobs'],
    ['/anything', '/jobs']
  ]) {
    it(`signed out: ${url} opens for visitors (${expected})`, async () => {
      setup(false);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(url);
      expect(TestBed.inject(Router).url).toBe(expected);
    });
  }

  it('signed out: an edit page sends the visitor to the welcome page', async () => {
    setup(false);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/jobs/7/edit');
    expect(TestBed.inject(Router).url).toBe('/welcome?returnUrl=%2Fjobs%2F7%2Fedit');
    expect(harness.routeNativeElement?.textContent).toContain('Sign in');
  });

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
