import { Routes } from '@angular/router';

import { authGuard, signedOutGuard } from './auth/auth.guard';

// loadComponent() downloads a page only when someone opens it (lazy loading), which keeps the first load small.
// Visitors can open the jobs list (sample jobs) and the Add job form (Save asks them to sign in).
// Editing a real job needs sign-in. The API still requires a token for every /api/jobs call.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'jobs' },
  {
    path: 'welcome',
    canActivate: [signedOutGuard],
    loadComponent: () => import('./welcome/welcome').then(m => m.WelcomeComponent)
  },
  {
    path: 'jobs',
    children: [
      { path: '', loadComponent: () => import('./jobs/job-list').then(m => m.JobListComponent) },
      { path: 'new', loadComponent: () => import('./jobs/job-form').then(m => m.JobFormComponent) },
      {
        path: ':id/edit',
        canActivate: [authGuard],
        loadComponent: () => import('./jobs/job-form').then(m => m.JobFormComponent)
      }
    ]
  },
  { path: '**', redirectTo: 'jobs' }
];
