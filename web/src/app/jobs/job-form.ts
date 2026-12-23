import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { JOB_LIMITS, JOB_STATUSES, JobRequest, JobStatus } from '../models/job';
import { describeError, fieldErrors } from '../services/api-errors';
import { JobsService } from '../services/jobs.service';

type FieldName = 'company' | 'role' | 'status' | 'appliedOn' | 'notes';

// One component handles both routes: /jobs/new (add) and /jobs/:id/edit (edit).
@Component({
  selector: 'app-job-form',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './job-form.html'
})
export class JobFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly jobsService = inject(JobsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly limits = JOB_LIMITS;
  protected readonly statuses = JOB_STATUSES;

  // The :id segment from the URL. It is null on the add page.
  protected readonly jobId = this.route.snapshot.paramMap.get('id');
  protected readonly isEdit = this.jobId !== null;

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  // Messages the API sent back for specific fields (400 ProblemDetails).
  private readonly serverErrors = signal<Record<string, string>>({});

  // Reactive forms: the form is a tree of controls in TypeScript. Validators here mirror the API DTO rules.
  // nonNullable means values are never null, so an empty field is '' rather than null.
  protected readonly form = this.fb.nonNullable.group({
    company: ['', [Validators.required, Validators.maxLength(JOB_LIMITS.companyMax)]],
    role: ['', [Validators.required, Validators.maxLength(JOB_LIMITS.roleMax)]],
    status: ['Applied' as JobStatus, [Validators.required]],
    appliedOn: ['', [Validators.required]],
    notes: ['', [Validators.maxLength(JOB_LIMITS.notesMax)]]
  });

  ngOnInit(): void {
    if (!this.isEdit) {
      return;
    }
    this.loading.set(true);
    this.jobsService.get(Number(this.jobId)).subscribe({
      next: job => {
        this.form.patchValue({
          company: job.company,
          role: job.role,
          status: job.status,
          appliedOn: job.appliedOn,
          notes: job.notes ?? ''
        });
        this.loading.set(false);
      },
      error: err => {
        this.loadError.set(describeError(err));
        this.loading.set(false);
      }
    });
  }

  // Message to show under a field: server message first, then the client-side rule that failed.
  protected fieldError(name: FieldName): string | null {
    const server = this.serverErrors()[name.toLowerCase()];
    if (server) {
      return server;
    }
    const control = this.form.controls[name];
    if (!control.touched) {
      return null;
    }
    if (control.hasError('required')) {
      return 'This field is required.';
    }
    const maxLength = control.errors?.['maxlength'];
    if (maxLength) {
      return `Must be ${maxLength.requiredLength} characters or fewer.`;
    }
    return null;
  }

  protected submit(): void {
    this.formError.set(null);
    this.serverErrors.set({});

    if (this.form.invalid) {
      // Mark every field as touched so all the error messages appear at once.
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const request: JobRequest = {
      company: value.company.trim(),
      role: value.role.trim(),
      status: value.status,
      appliedOn: value.appliedOn,
      notes: value.notes.trim() || null
    };

    this.saving.set(true);
    // Both calls return an Observable; the result isn't used here, so unknown is enough.
    const call: Observable<unknown> = this.isEdit
      ? this.jobsService.update(Number(this.jobId), request)
      : this.jobsService.create(request);

    call.subscribe({
      next: () => this.router.navigateByUrl('/jobs'),
      error: err => {
        this.saving.set(false);
        this.serverErrors.set(fieldErrors(err));
        this.formError.set(describeError(err));
      }
    });
  }
}
