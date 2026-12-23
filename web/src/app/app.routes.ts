import { Routes } from '@angular/router';

// loadComponent() downloads a page only when someone opens it (lazy loading), which keeps the first load small.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'jobs' },
  { path: 'jobs', loadComponent: () => import('./jobs/job-list').then(m => m.JobListComponent) },
  { path: 'jobs/new', loadComponent: () => import('./jobs/job-form').then(m => m.JobFormComponent) },
  { path: 'jobs/:id/edit', loadComponent: () => import('./jobs/job-form').then(m => m.JobFormComponent) },
  { path: '**', redirectTo: 'jobs' }
];
