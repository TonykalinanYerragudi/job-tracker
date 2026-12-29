import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';

import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

// True only for our own API: same origin (scheme, host and port) as apiBaseUrl, and a path under /api/.
// Comparing parsed origins, not text prefixes, means "http://localhost:5050.evil.example" never matches.
// Every other request (sign-in service, telemetry, other sites) never gets the token.
export function isApiRequest(url: string, apiBaseUrl: string = environment.apiBaseUrl): boolean {
  let target: URL;
  try {
    target = new URL(url, window.location.origin);
  } catch {
    return false;
  }
  const sameOrigin = target.origin === new URL(apiBaseUrl).origin;
  return sameOrigin && (target.pathname === '/api' || target.pathname.startsWith('/api/'));
}

// An interceptor sees every HttpClient request. For API calls it gets a token from MSAL (cached or
// silently renewed) and adds "Authorization: Bearer <token>". The token itself is never logged.
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApiRequest(req.url)) {
    return next(req);
  }
  const auth = inject(AuthService);
  return from(auth.getApiToken()).pipe(
    switchMap(token => next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))),
    catchError(err => {
      // The API refused the token (expired, revoked, or for another app): ask the user to sign in again.
      if (err instanceof HttpErrorResponse && err.status === 401) {
        auth.markSessionExpired();
      }
      return throwError(() => err);
    })
  );
};
