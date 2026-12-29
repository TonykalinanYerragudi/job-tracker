import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { FakeAuth, createFakeAuth, provideFakeAuth } from '../auth/testing';
import { environment } from '../../environments/environment';
import { Job } from '../models/job';
import { JobListComponent } from './job-list';
import { SAMPLE_JOBS } from './sample-jobs';

describe('JobListComponent', () => {
  let auth: FakeAuth;
  let http: HttpTestingController;
  const url = `${environment.apiBaseUrl}/api/jobs`;
  const realJob: Job = {
    id: 42, company: 'Real Co', role: 'Engineer', status: 'Applied', appliedOn: '2026-12-20',
    notes: null, createdAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z'
  };

  async function render(signedIn: boolean) {
    auth = createFakeAuth({ signedIn });
    TestBed.configureTestingModule({
      imports: [JobListComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideFakeAuth(auth)]
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(JobListComponent);
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => http.verify());

  const el = (f: { nativeElement: HTMLElement }) => f.nativeElement;
  const companies = (f: { nativeElement: HTMLElement }) =>
    Array.from(el(f).querySelectorAll('tbody tr td:first-child')).map(td => td.textContent?.trim());
  const button = (f: { nativeElement: HTMLElement }, label: string, index = 0) =>
    Array.from(el(f).querySelectorAll('button')).filter(b => b.textContent?.trim() === label)[index];

  describe('signed out', () => {
    it('shows the sample jobs, labelled, with the sign-in banner, and never calls the API', async () => {
      const fixture = await render(false);

      expect(companies(fixture)).toEqual(SAMPLE_JOBS.map(j => j.company));
      expect(el(fixture).querySelector('.sample-label')?.textContent).toContain('Sample data');
      expect(el(fixture).querySelector('.guest-banner')?.textContent).toContain('Sign in to track your own jobs');
      http.expectNone(url);
    });

    it('banner Sign in starts sign-in and comes back to the list', async () => {
      const fixture = await render(false);
      button(fixture, 'Sign in').click();
      expect(auth.signIn).toHaveBeenCalledWith('/jobs');
    });

    for (const action of ['Edit', 'Delete']) {
      it(`${action} on a sample job shows the sign-in dialog instead`, async () => {
        const confirmSpy = vi.spyOn(window, 'confirm');
        const fixture = await render(false);

        button(fixture, action).click();
        await fixture.whenStable();

        const dialog = el(fixture).querySelector('[role="dialog"]');
        expect(dialog?.textContent).toContain('Sign in');
        expect(confirmSpy).not.toHaveBeenCalled();
        http.expectNone(() => true);

        (dialog!.querySelector('button.primary') as HTMLButtonElement).click();
        expect(auth.signIn).toHaveBeenCalledWith('/jobs');
        confirmSpy.mockRestore();
      });
    }

    it('dialog Cancel closes it', async () => {
      const fixture = await render(false);
      button(fixture, 'Edit').click();
      await fixture.whenStable();
      button(fixture, 'Cancel').click();
      await fixture.whenStable();
      expect(el(fixture).querySelector('[role="dialog"]')).toBeNull();
      expect(auth.signIn).not.toHaveBeenCalled();
    });
  });

  describe('signed in', () => {
    it("shows only the user's real jobs, never the samples or the label", async () => {
      const fixture = await render(true);
      http.expectOne(url).flush([realJob]);
      await fixture.whenStable();

      expect(companies(fixture)).toEqual(['Real Co']);
      expect(el(fixture).querySelector('.sample-label')).toBeNull();
      expect(el(fixture).querySelector('.guest-banner')).toBeNull();
    });

    it('a new user with no jobs sees "Add your first job"', async () => {
      const fixture = await render(true);
      http.expectOne(url).flush([]);
      await fixture.whenStable();

      expect(companies(fixture)).toEqual([]);
      expect(el(fixture).textContent).toContain('No applications yet.');
      expect(el(fixture).textContent).toContain('Add your first job');
    });

    it('does not show samples while the real jobs are loading', async () => {
      const fixture = await render(true);
      expect(companies(fixture)).toEqual([]);
      expect(el(fixture).textContent).toContain('Loading jobs');
      http.expectOne(url).flush([]);
    });
  });

  describe('sign-out', () => {
    it("clears the user's jobs from the screen and shows the samples again", async () => {
      const fixture = await render(true);
      http.expectOne(url).flush([realJob]);
      await fixture.whenStable();
      expect(companies(fixture)).toEqual(['Real Co']);

      auth.isSignedIn.set(false);
      await fixture.whenStable();

      expect(companies(fixture)).toEqual(SAMPLE_JOBS.map(j => j.company));
      expect(el(fixture).textContent).not.toContain('Real Co');
      expect(el(fixture).querySelector('.sample-label')).not.toBeNull();
    });

    it('a late answer from the API after sign-out does not replace the samples', async () => {
      const fixture = await render(true);
      const pending = http.expectOne(url);

      auth.isSignedIn.set(false);
      await fixture.whenStable();

      expect(pending.cancelled).toBe(true);
      expect(companies(fixture)).toEqual(SAMPLE_JOBS.map(j => j.company));
    });
  });
});
