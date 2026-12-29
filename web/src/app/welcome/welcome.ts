import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { AuthService } from '../auth/auth.service';

// What signed-out visitors see. The Sign in button starts the redirect to Entra External ID.
@Component({
  selector: 'app-welcome',
  templateUrl: './welcome.html'
})
export class WelcomeComponent {
  protected readonly auth = inject(AuthService);
  // The page the guard sent them away from (e.g. /jobs/new), so sign-in can return there.
  private readonly returnUrl = inject(ActivatedRoute).snapshot.queryParamMap.get('returnUrl') ?? '/jobs';

  protected signIn(): void {
    this.auth.signIn(this.returnUrl);
  }
}
