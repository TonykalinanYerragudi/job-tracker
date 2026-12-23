import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import { Job, JobRequest } from '../models/job';

// Talks to the Jobs endpoints in api/Controllers/JobsController.cs.
// @Injectable({ providedIn: 'root' }) makes one shared instance for the whole app.
@Injectable({ providedIn: 'root' })
export class JobsService {
  // inject() is the modern way to get a dependency, instead of a constructor parameter.
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/api/jobs`;

  // GET /api/jobs -> 200 with an array
  list(): Observable<Job[]> {
    return this.http.get<Job[]>(this.url);
  }

  // GET /api/jobs/{id} -> 200 or 404
  get(id: number): Observable<Job> {
    return this.http.get<Job>(`${this.url}/${id}`);
  }

  // POST /api/jobs -> 201 with the created job
  create(request: JobRequest): Observable<Job> {
    return this.http.post<Job>(this.url, request);
  }

  // PUT /api/jobs/{id} -> 204 No Content
  update(id: number, request: JobRequest): Observable<void> {
    return this.http.put<void>(`${this.url}/${id}`, request);
  }

  // DELETE /api/jobs/{id} -> 204 No Content
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}
