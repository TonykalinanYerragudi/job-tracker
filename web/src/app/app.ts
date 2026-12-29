import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from './auth/auth.service';

// The shell: a header with navigation and the signed-in user, and <router-outlet> where the current page appears.
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  // Header "Sign in" and "Sign in again": come back to the page the user is on.
  protected signIn(): void {
    this.auth.signIn(this.router.url);
  }
}
