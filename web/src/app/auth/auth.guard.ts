import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from './auth.service';

// A guard decides whether a route may open. Signed in: yes. Signed out: go to the welcome page,
// remembering the page they wanted (returnUrl) so sign-in can bring them back to it.
export const authGuard: CanActivateFn = (_route, state) => {
  if (inject(AuthService).isSignedIn()) {
    return true;
  }
  return inject(Router).createUrlTree(['/welcome'], { queryParams: { returnUrl: state.url } });
};

// The welcome page is for signed-out visitors. Signed-in users go straight to their jobs.
export const signedOutGuard: CanActivateFn = () =>
  inject(AuthService).isSignedIn() ? inject(Router).createUrlTree(['/jobs']) : true;
