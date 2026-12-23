import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { JOB_STATUSES, Job, JobStatus } from '../models/job';
import { describeError } from '../services/api-errors';
import { JobsService } from '../services/jobs.service';

type StatusFilter = JobStatus | 'All';

@Component({
  selector: 'app-job-list',
  imports: [RouterLink],
  templateUrl: './job-list.html'
})
export class JobListComponent implements OnInit {
  private readonly jobsService = inject(JobsService);

  protected readonly statuses = JOB_STATUSES;

  // Signals hold state the template reads. When one changes, only the parts of the template that use it update.
  protected readonly jobs = signal<Job[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly filter = signal<StatusFilter>('All');

  // computed() re-runs automatically when `jobs` or `filter` change. Nothing to keep in sync by hand.
  protected readonly visibleJobs = computed(() => {
    const status = this.filter();
    return status === 'All' ? this.jobs() : this.jobs().filter(job => job.status === status);
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    // subscribe() starts the HTTP request. Nothing is sent until someone subscribes.
    this.jobsService.list().subscribe({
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

  protected onFilterChange(event: Event): void {
    this.filter.set((event.target as HTMLSelectElement).value as StatusFilter);
  }

  protected remove(job: Job): void {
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
