import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { AuthService, SessionExpiredError } from '../auth/auth.service';
import { JOB_LIMITS, JOB_STATUSES, JobRequest, JobStatus } from '../models/job';
import { describeError, fieldErrors } from '../services/api-errors';
import { JobsService } from '../services/jobs.service';
import { SignInPromptComponent } from '../shared/sign-in-prompt';
import { JobDraftService } from './job-draft.service';

type FieldName = 'company' | 'role' | 'status' | 'appliedOn' | 'notes';

// Why the sign-in dialog is open: a visitor pressed Save, or the session expired during a save.
type SignInReason = 'guest' | 'expired';

// One component handles both routes: /jobs/new (add) and /jobs/:id/edit (edit).
// Visitors can fill in /jobs/new; Save asks them to sign in. The values wait in sessionStorage
// (JobDraftService) during the sign-in redirect and come back here afterwards. Nothing saves by itself.
@Component({
  selector: 'app-job-form',
  imports: [ReactiveFormsModule, RouterLink, SignInPromptComponent],
  templateUrl: './job-form.html'
})
export class JobFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly jobsService = inject(JobsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly drafts = inject(JobDraftService);

  protected readonly limits = JOB_LIMITS;
  protected readonly statuses = JOB_STATUSES;

  // The :id segment from the URL. It is null on the add page.
  protected readonly jobId = this.route.snapshot.paramMap.get('id');
  protected readonly isEdit = this.jobId !== null;
  private readonly draftId = this.jobId === null ? null : Number(this.jobId);

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  // Messages the API sent back for specific fields (400 ProblemDetails).
  private readonly serverErrors = signal<Record<string, string>>({});
  protected readonly signInReason = signal<SignInReason | null>(null);
  // True when the form was refilled from values saved before signing in.
  protected readonly restored = signal(false);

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
      this.restoreDraft();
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
        // Unsaved changes from before the session expired win over the stored job.
        this.restoreDraft();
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

    // Visitors can try the form, but saving needs an account.
    if (!this.auth.isSignedIn()) {
      this.signInReason.set('guest');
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
      next: () => {
        this.drafts.clear();
        this.router.navigateByUrl('/jobs');
      },
      error: err => {
        this.saving.set(false);
        if (err instanceof SessionExpiredError || (err instanceof HttpErrorResponse && err.status === 401)) {
          // Keep what they typed and ask them to sign in again; it comes back after sign-in.
          this.saveDraft();
          this.signInReason.set('expired');
          return;
        }
        this.serverErrors.set(fieldErrors(err));
        this.formError.set(describeError(err));
      }
    });
  }

  // Dialog "Sign in": keep the values, then go to the sign-in page and come back to this form.
  protected signInToSave(): void {
    this.saveDraft();
    this.signInReason.set(null);
    this.auth.signIn(this.router.url);
  }

  // Dialog "Cancel": stay on the form with the values as they are.
  // A visitor's values are not kept in storage. After an expired session they stay stored, because the
  // "Sign in again" banner at the top can still be used, and the values should come back after it.
  protected closeSignIn(): void {
    if (this.signInReason() === 'guest') {
      this.drafts.clear();
    }
    this.signInReason.set(null);
  }

  // Form "Cancel" and "Back to jobs": forget the unsaved values.
  protected discard(): void {
    this.drafts.clear();
  }

  private saveDraft(): void {
    this.drafts.save({ jobId: this.draftId, values: this.form.getRawValue() });
  }

  private restoreDraft(): void {
    const draft = this.drafts.load(this.draftId);
    if (draft) {
      this.form.setValue(draft.values);
      this.form.markAllAsTouched(); // show any problems right away
      this.restored.set(true);
    }
  }
}
