import { Injectable } from '@angular/core';

import { JOB_STATUSES, JobStatus } from '../models/job';

// The Add/Edit form's values, kept while the user goes away to sign in.
export interface JobDraftValues {
  company: string;
  role: string;
  status: JobStatus;
  appliedOn: string;
  notes: string;
}

export interface JobDraft {
  jobId: number | null; // null = Add job; a number = editing that job
  values: JobDraftValues;
}

const STORAGE_KEY = 'jobtracker.jobDraft';

// Stores one unsaved form in sessionStorage: it survives the sign-in redirect (same tab), and the
// browser deletes it when the tab closes. Cleared after a save, a cancel, or sign-out.
@Injectable({ providedIn: 'root' })
export class JobDraftService {
  save(draft: JobDraft): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Storage full or blocked: the user can still type the job again.
    }
  }

  // Returns the stored draft if it is for this form (same jobId) and looks valid; otherwise null.
  load(jobId: number | null): JobDraft | null {
    let raw: string | null;
    try {
      raw = sessionStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
    if (!raw) {
      return null;
    }
    try {
      const draft = JSON.parse(raw) as unknown;
      return isDraft(draft) && draft.jobId === jobId ? draft : null;
    } catch {
      return null;
    }
  }

  clear(): void {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing to clear.
    }
  }
}

// sessionStorage is plain text, so check the shape before trusting it.
function isDraft(value: unknown): value is JobDraft {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { jobId, values } = value as Record<string, unknown>;
  if (jobId !== null && typeof jobId !== 'number') {
    return false;
  }
  if (typeof values !== 'object' || values === null) {
    return false;
  }
  const v = values as Record<string, unknown>;
  return (
    ['company', 'role', 'appliedOn', 'notes'].every(key => typeof v[key] === 'string') &&
    JOB_STATUSES.includes(v['status'] as JobStatus)
  );
}
