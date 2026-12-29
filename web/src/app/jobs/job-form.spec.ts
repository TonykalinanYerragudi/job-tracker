import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { authInterceptor } from '../auth/auth.interceptor';
import { SessionExpiredError } from '../auth/auth.service';
import { FakeAuth, createFakeAuth, provideFakeAuth } from '../auth/testing';
import { environment } from '../../environments/environment';
import { JobDraftService, JobDraftValues } from './job-draft.service';
import { JobFormComponent } from './job-form';

@Component({ template: 'jobs list' })
class ListStub {}

describe('JobFormComponent', () => {
  let auth: FakeAuth;
  let http: HttpTestingController;
  let drafts: JobDraftService;
  const url = `${environment.apiBaseUrl}/api/jobs`;
  const typed: JobDraftValues = { company: 'Contoso', role: 'Developer', status: 'Interviewing', appliedOn: '2026-12-01', notes: 'Met the team' };

  // The real interceptor runs too, so a token that can't be renewed behaves as in the app.
  async function open(path: string, signedIn: boolean) {
    auth = createFakeAuth({ signedIn });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'jobs', component: ListStub },
          { path: 'jobs/new', component: JobFormComponent },
          { path: 'jobs/:id/edit', component: JobFormComponent }
        ]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideFakeAuth(auth)
      ]
    });
    http = TestBed.inject(HttpTestingController);
    drafts = TestBed.inject(JobDraftService);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(path);
    return harness;
  }

  beforeEach(() => sessionStorage.clear());
  afterEach(() => http.verify());

  const tick = () => new Promise(resolve => setTimeout(resolve));
  const root = (h: RouterTestingHarness) => h.routeNativeElement as HTMLElement;
  const field = (h: RouterTestingHarness, name: string) =>
    root(h).querySelector(`[formcontrolname="${name}"]`) as HTMLInputElement;
  const dialog = (h: RouterTestingHarness) => root(h).querySelector('[role="dialog"]');
  const button = (h: RouterTestingHarness, label: string, scope: Element | null = root(h)) =>
    Array.from(scope!.querySelectorAll('button')).find(b => b.textContent?.trim() === label) as HTMLButtonElement;

  async function fill(h: RouterTestingHarness, values: JobDraftValues) {
    for (const [name, value] of Object.entries(values)) {
      const el = field(h, name);
      el.value = value;
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
    }
    await h.fixture.whenStable();
  }

  async function save(h: RouterTestingHarness) {
    root(h).querySelector('form')!.dispatchEvent(new Event('submit'));
    await h.fixture.whenStable();
  }

  const formValues = (h: RouterTestingHarness) =>
    Object.fromEntries(Object.keys(typed).map(name => [name, field(h, name).value]));

  describe('visitor (signed out)', () => {
    it('can type, and Save shows "Sign in to save your job" without calling the API', async () => {
      const h = await open('/jobs/new', false);
      await fill(h, typed);
      await save(h);

      expect(dialog(h)?.textContent).toContain('Sign in to save your job');
      expect(button(h, 'Sign in', dialog(h))).toBeTruthy();
      expect(button(h, 'Cancel', dialog(h))).toBeTruthy();
      http.expectNone(() => true);
      expect(drafts.load(null)).toBeNull(); // nothing stored until they choose Sign in
    });

    it('an invalid form shows field errors, not the dialog', async () => {
      const h = await open('/jobs/new', false);
      await save(h);

      expect(dialog(h)).toBeNull();
      expect(root(h).textContent).toContain('This field is required.');
    });

    it('dialog Sign in keeps the values in sessionStorage and returns to the form after sign-in', async () => {
      const h = await open('/jobs/new', false);
      await fill(h, typed);
      await save(h);

      button(h, 'Sign in', dialog(h)).click();

      expect(drafts.load(null)?.values).toEqual(typed);
      expect(auth.signIn).toHaveBeenCalledWith('/jobs/new');
    });

    it('dialog Cancel closes it, keeps the typed values on screen, and stores nothing', async () => {
      const h = await open('/jobs/new', false);
      await fill(h, typed);
      await save(h);

      button(h, 'Cancel', dialog(h)).click();
      await h.fixture.whenStable();

      expect(dialog(h)).toBeNull();
      expect(formValues(h)).toEqual(typed);
      expect(drafts.load(null)).toBeNull();
      expect(auth.signIn).not.toHaveBeenCalled();
    });
  });

  describe('after signing in', () => {
    it('reopens the form with the kept values and does not save by itself', async () => {

      new JobDraftService().save({ jobId: null, values: typed });

      const h = await open('/jobs/new', true);
      await tick();

      expect(formValues(h)).toEqual(typed);
      expect(root(h).textContent).toContain('Check it and press Save');
      http.expectNone(url); // no automatic save
    });

    it('Save sends the job, then clears the kept values', async () => {
      new JobDraftService().save({ jobId: null, values: typed });
      const h = await open('/jobs/new', true);
      await save(h);
      await tick(); // the interceptor gets the token first

      const req = http.expectOne(url);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ ...typed });
      req.flush({ id: 1 }, { status: 201, statusText: 'Created' });
      await h.fixture.whenStable();

      expect(drafts.load(null)).toBeNull();
    });

    it('the form Cancel clears the kept values', async () => {
      new JobDraftService().save({ jobId: null, values: typed });
      const h = await open('/jobs/new', true);

      (Array.from(root(h).querySelectorAll('a')).find(a => a.textContent?.trim() === 'Cancel') as HTMLAnchorElement).click();

      expect(drafts.load(null)).toBeNull();
    });

    it('an edit draft is restored over the loaded job, and only for the same job', async () => {
      new JobDraftService().save({ jobId: 7, values: typed });
      const h = await open('/jobs/7/edit', true);
      await tick();
      http.expectOne(`${url}/7`).flush({ id: 7, company: 'Old', role: 'Old', status: 'Applied', appliedOn: '2026-01-01', notes: null });
      await h.fixture.whenStable();

      expect(formValues(h)).toEqual(typed);
    });
  });

  describe('session expires during a save', () => {
    for (const [name, fail] of [
      ['the token cannot be renewed', () => auth.getApiToken.mockRejectedValueOnce(new SessionExpiredError())],
      ['the API answers 401', () => undefined]
    ] as const) {
      it(`${name}: keeps the values and asks the user to sign in again`, async () => {
        const h = await open('/jobs/new', true);
        await fill(h, typed);
        fail();
        await save(h);
        await tick();
        if (name === 'the API answers 401') {
          http.expectOne(url).flush(null, { status: 401, statusText: 'Unauthorized' });
        }
        await h.fixture.whenStable();

        expect(dialog(h)?.textContent).toContain('Sign in again to save your job');
        expect(formValues(h)).toEqual(typed);
        expect(drafts.load(null)?.values).toEqual(typed);

        button(h, 'Sign in', dialog(h)).click();
        expect(auth.signIn).toHaveBeenCalledWith('/jobs/new');
      });
    }

    it('closing that dialog keeps the stored values for the "Sign in again" banner', async () => {
      const h = await open('/jobs/new', true);
      await fill(h, typed);
      auth.getApiToken.mockRejectedValueOnce(new SessionExpiredError());
      await save(h);
      await tick();
      await h.fixture.whenStable();

      button(h, 'Cancel', dialog(h)).click();
      await h.fixture.whenStable();

      expect(dialog(h)).toBeNull();
      expect(drafts.load(null)?.values).toEqual(typed);
    });
  });
});
