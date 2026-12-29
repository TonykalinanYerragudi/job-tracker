import { AuthError } from '@azure/msal-browser';

import { environment } from '../../environments/environment';

// What we log about a failed MSAL call: enough to diagnose it, nothing secret.
export interface AuthErrorDetails {
  errorCode: string; // MSAL's code, e.g. "invalid_request", "endpoints_resolution_error"
  subError: string | null; // e.g. "consent_required"
  aadstsCode: string | null; // Entra's code, e.g. "AADSTS9002326"
  message: string; // with URLs cut down to their origin and sign-in parameters redacted
}

// Only the origin of any URL in the message: no paths, no ?query, no #fragment (which may hold a code).
const URL_PATTERN = /https?:\/\/[^\s"'<>]+/gi;
// Sign-in values that might appear outside a URL, e.g. "code=..." or "id_token: ...".
const SECRET_PARAMS = /\b(code|state|id_token|access_token|refresh_token|client_info|session_state|code_verifier|assertion)(\s*[=:]\s*)[^\s&#,;]+/gi;
// A JWT (three base64url parts) anywhere in the text.
const JWT_PATTERN = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;

export function sanitizeAuthMessage(message: string): string {
  return message
    .replace(URL_PATTERN, url => {
      try {
        return `${new URL(url).origin}/[…]`;
      } catch {
        return '[url]';
      }
    })
    .replace(JWT_PATTERN, '[redacted-token]')
    .replace(SECRET_PARAMS, '$1$2[redacted]');
}

export function authErrorDetails(err: unknown): AuthErrorDetails {
  if (err instanceof AuthError) {
    const errorNo = (err as AuthError & { errorNo?: string }).errorNo; // set on ServerError
    const aadsts = errorNo ? `AADSTS${errorNo}` : (/AADSTS\d+/.exec(err.errorMessage)?.[0] ?? null);
    return {
      errorCode: err.errorCode,
      subError: err.subError || null,
      aadstsCode: aadsts,
      message: sanitizeAuthMessage(err.errorMessage || err.message)
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return { errorCode: 'non_msal_error', subError: null, aadstsCode: /AADSTS\d+/.exec(message)?.[0] ?? null, message: sanitizeAuthMessage(message) };
}

// Development and Docker builds only (environment.logAuthErrors). Production logs nothing.
export function logAuthError(context: string, err: unknown, enabled: boolean = environment.logAuthErrors): void {
  if (!enabled) {
    return;
  }
  const d = authErrorDetails(err);
  console.error(
    `[auth] ${context} failed: errorCode=${d.errorCode}` +
      (d.subError ? ` subError=${d.subError}` : '') +
      ` aadsts=${d.aadstsCode ?? 'none'} message="${d.message}"`
  );
}
