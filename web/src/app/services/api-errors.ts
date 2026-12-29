import { HttpErrorResponse } from '@angular/common/http';

import { SessionExpiredError } from '../auth/auth.service';

// Shape of an ASP.NET Core ProblemDetails response (what the API returns on errors).
// For validation failures (400), `errors` maps each field to a list of messages.
interface ProblemDetails {
  title?: string;
  status?: number;
  detail?: string;
  errors?: Record<string, string[]>;
}

// One readable message for a failed request, for a banner at the top of a page.
export function describeError(err: unknown): string {
  if (err instanceof SessionExpiredError) {
    return 'Your session has expired. Sign in again to continue.';
  }
  if (!(err instanceof HttpErrorResponse)) {
    return 'Something went wrong.';
  }
  if (err.status === 0) {
    return 'Cannot reach the API. Is it running, and is CORS set up for this origin?';
  }
  // 401: the API did not accept the sign-in token (missing, expired or not for this API).
  if (err.status === 401) {
    return 'You are not signed in, or your sign-in has expired. Sign in again to continue.';
  }
  // 403: signed in, but the token lacks the Jobs.ReadWrite permission.
  if (err.status === 403) {
    return "You are signed in, but your account doesn't have permission to use Job Tracker.";
  }
  if (err.status === 404) {
    return 'That job no longer exists.';
  }
  const problem = err.error as ProblemDetails | null;
  if (problem?.title) {
    return problem.title;
  }
  return `Request failed (${err.status}).`;
}

// Field-level messages from a 400 response, keyed by lowercase field name.
// ASP.NET may send "Company" or "company" depending on JSON settings, so we normalise the key.
export function fieldErrors(err: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!(err instanceof HttpErrorResponse) || err.status !== 400) {
    return result;
  }
  const problem = err.error as ProblemDetails | null;
  for (const [field, messages] of Object.entries(problem?.errors ?? {})) {
    result[field.toLowerCase()] = messages[0] ?? 'Invalid value.';
  }
  return result;
}
