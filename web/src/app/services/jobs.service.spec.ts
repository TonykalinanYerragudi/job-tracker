import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../environments/environment';
import { Job, JobRequest } from '../models/job';
import { JobsService } from './jobs.service';

describe('JobsService', () => {
  let service: JobsService;
  let http: HttpTestingController;
  const base = `${environment.apiBaseUrl}/api/jobs`;

  const sample: Job = {
    id: 7,
    company: 'Contoso',
    role: 'Developer',
    status: 'Applied',
    appliedOn: '2026-12-01',
    notes: null,
    createdAt: '2026-12-21T09:00:00Z',
    updatedAt: '2026-12-21T09:00:00Z'
  };

  const request: JobRequest = {
    company: 'Contoso',
    role: 'Developer',
    status: 'Applied',
    appliedOn: '2026-12-01',
    notes: null
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(JobsService);
    http = TestBed.inject(HttpTestingController);
  });

  // Fails the test if any request was made but not answered by the test.
  afterEach(() => http.verify());

  it('list() sends GET to /api/jobs and returns the jobs', () => {
    let result: Job[] | undefined;
    service.list().subscribe(jobs => (result = jobs));

    const req = http.expectOne(base);
    expect(req.request.method).toBe('GET');
    req.flush([sample]);

    expect(result).toEqual([sample]);
  });

  it('get() sends GET to /api/jobs/{id}', () => {
    let result: Job | undefined;
    service.get(7).subscribe(job => (result = job));

    const req = http.expectOne(`${base}/7`);
    expect(req.request.method).toBe('GET');
    req.flush(sample);

    expect(result?.company).toBe('Contoso');
  });

  it('create() sends POST with the request body and returns the created job', () => {
    let result: Job | undefined;
    service.create(request).subscribe(job => (result = job));

    const req = http.expectOne(base);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush(sample, { status: 201, statusText: 'Created' });

    expect(result?.id).toBe(7);
  });

  it('update() sends PUT to /api/jobs/{id} with the body', () => {
    service.update(7, { ...request, status: 'Offer' }).subscribe();

    const req = http.expectOne(`${base}/7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.status).toBe('Offer');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('delete() sends DELETE to /api/jobs/{id}', () => {
    service.delete(7).subscribe();

    const req = http.expectOne(`${base}/7`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('passes a 400 validation error through to the caller', () => {
    let error: HttpErrorResponse | undefined;
    service.create({ ...request, company: '' }).subscribe({
      error: (err: HttpErrorResponse) => (error = err)
    });

    http.expectOne(base).flush(
      { title: 'One or more validation errors occurred.', status: 400, errors: { company: ['The Company field is required.'] } },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(error?.status).toBe(400);
    expect(error?.error.errors.company).toEqual(['The Company field is required.']);
  });
});
