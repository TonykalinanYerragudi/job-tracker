import { Routes } from '@angular/router';

import { authGuard, signedOutGuard } from './auth/auth.guard';

// loadComponent() downloads a page only when someone opens it (lazy loading), which keeps the first load small.
// All jobs pages sit under one parent with canActivateChild, so every one of them needs sign-in,
// including pages added later under "jobs".
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'jobs' },
  {
    path: 'welcome',
    canActivate: [signedOutGuard],
    loadComponent: () => import('./welcome/welcome').then(m => m.WelcomeComponent)
  },
  {
    path: 'jobs',
    canActivateChild: [authGuard],
    children: [
      { path: '', loadComponent: () => import('./jobs/job-list').then(m => m.JobListComponent) },
      { path: 'new', loadComponent: () => import('./jobs/job-form').then(m => m.JobFormComponent) },
      { path: ':id/edit', loadComponent: () => import('./jobs/job-form').then(m => m.JobFormComponent) }
    ]
  },
  { path: '**', redirectTo: 'jobs' }
];
