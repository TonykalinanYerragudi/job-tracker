import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { JOB_STATUSES, Job, JobStatus } from '../models/job';
import { describeError } from '../services/api-errors';
import { JobsService } from '../services/jobs.service';
import { SignInPromptComponent } from '../shared/sign-in-prompt';
import { SAMPLE_JOBS } from './sample-jobs';

type StatusFilter = JobStatus | 'All';

// Signed out: shows made-up sample jobs (no API call) so visitors can try the app.
// Signed in: shows only the user's real jobs from the API, never the samples.
@Component({
  selector: 'app-job-list',
  imports: [RouterLink, SignInPromptComponent],
  templateUrl: './job-list.html'
})
export class JobListComponent {
  private readonly jobsService = inject(JobsService);
  protected readonly auth = inject(AuthService);

  protected readonly statuses = JOB_STATUSES;

  // Signals hold state the template reads. When one changes, only the parts of the template that use it update.
  protected readonly jobs = signal<Job[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly filter = signal<StatusFilter>('All');
  protected readonly isSample = computed(() => !this.auth.isSignedIn());
  // Shown when a visitor tries to edit or delete a sample job.
  protected readonly showSignInPrompt = signal(false);

  // computed() re-runs automatically when `jobs` or `filter` change. Nothing to keep in sync by hand.
  protected readonly visibleJobs = computed(() => {
    const status = this.filter();
    return status === 'All' ? this.jobs() : this.jobs().filter(job => job.status === status);
  });

  private request?: Subscription;

  constructor() {
    // Runs now and again whenever sign-in state changes (e.g. sign-out clears the user's jobs at once).
    effect(() => {
      const signedIn = this.auth.isSignedIn();
      untracked(() => (signedIn ? this.load() : this.showSamples()));
    });
  }

  protected load(): void {
    if (!this.auth.isSignedIn()) {
      this.showSamples();
      return;
    }
    this.request?.unsubscribe();
    this.jobs.set([]); // never show another state's jobs while loading
    this.loading.set(true);
    this.error.set(null);
    // subscribe() starts the HTTP request. Nothing is sent until someone subscribes.
    this.request = this.jobsService.list().subscribe({
      next: jobs => {
        this.jobs.set(jobs);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(describeError(err));
        this.loading.set(false);
      }
    });
  }

  private showSamples(): void {
    this.request?.unsubscribe(); // a late API answer must not replace the samples
    this.jobs.set([...SAMPLE_JOBS]);
    this.loading.set(false);
    this.error.set(null);
  }

  protected onFilterChange(event: Event): void {
    this.filter.set((event.target as HTMLSelectElement).value as StatusFilter);
  }

  protected signIn(): void {
    this.showSignInPrompt.set(false);
    this.auth.signIn('/jobs');
  }

  // Edit on a sample job: ask the visitor to sign in instead.
  protected editSample(): void {
    this.showSignInPrompt.set(true);
  }

  protected remove(job: Job): void {
    if (this.isSample()) {
      this.showSignInPrompt.set(true);
      return;
    }
    // Confirm before deleting. window.confirm is the simplest built-in dialog.
    if (!confirm(`Delete "${job.role}" at ${job.company}? This can't be undone.`)) {
      return;
    }
    this.jobsService.delete(job.id).subscribe({
      next: () => this.load(),
      error: err => this.error.set(describeError(err))
    });
  }
}
