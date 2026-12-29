import { Job } from '../models/job';

// Made-up jobs shown to signed-out visitors so they can see what the app does.
// They live only in the browser: never sent to or loaded from the API.
// Negative IDs so they can never be confused with a real job.
export const SAMPLE_JOBS: readonly Job[] = [
  {
    id: -1,
    company: 'Northwind Traders',
    role: 'Frontend Developer',
    status: 'Interviewing',
    appliedOn: '2026-12-15',
    notes: 'Second interview booked.',
    createdAt: '2026-12-15T09:00:00Z',
    updatedAt: '2026-12-20T09:00:00Z'
  },
  {
    id: -2,
    company: 'Contoso Health',
    role: 'Full Stack Engineer',
    status: 'Applied',
    appliedOn: '2026-12-10',
    notes: null,
    createdAt: '2026-12-10T09:00:00Z',
    updatedAt: '2026-12-10T09:00:00Z'
  },
  {
    id: -3,
    company: 'Fabrikam Labs',
    role: 'Junior .NET Developer',
    status: 'Offer',
    appliedOn: '2026-11-28',
    notes: 'Offer expires on Friday.',
    createdAt: '2026-11-28T09:00:00Z',
    updatedAt: '2026-12-18T09:00:00Z'
  },
  {
    id: -4,
    company: 'Tailspin Toys',
    role: 'Software Engineer Intern',
    status: 'Rejected',
    appliedOn: '2026-11-12',
    notes: null,
    createdAt: '2026-11-12T09:00:00Z',
    updatedAt: '2026-11-30T09:00:00Z'
  }
];
