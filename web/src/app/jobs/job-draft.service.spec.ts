import { TestBed } from '@angular/core/testing';

import { JobDraft, JobDraftService } from './job-draft.service';

describe('JobDraftService', () => {
  let drafts: JobDraftService;
  const draft: JobDraft = {
    jobId: null,
    values: { company: 'Contoso', role: 'Developer', status: 'Applied', appliedOn: '2026-12-01', notes: 'Hi' }
  };

  beforeEach(() => {
    sessionStorage.clear();
    drafts = TestBed.inject(JobDraftService);
  });

  it('keeps the values in sessionStorage and reads them back', () => {
    drafts.save(draft);
    expect(sessionStorage.length).toBe(1);
    expect(drafts.load(null)).toEqual(draft);
  });

  it('only returns a draft for the same form (Add job vs editing job 7)', () => {
    drafts.save(draft);
    expect(drafts.load(7)).toBeNull();
    drafts.save({ ...draft, jobId: 7 });
    expect(drafts.load(7)?.jobId).toBe(7);
    expect(drafts.load(null)).toBeNull();
  });

  it('clear() removes it', () => {
    drafts.save(draft);
    drafts.clear();
    expect(drafts.load(null)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('ignores stored text that is not a valid draft', () => {
    sessionStorage.setItem('jobtracker.jobDraft', '{not json');
    expect(drafts.load(null)).toBeNull();
    sessionStorage.setItem('jobtracker.jobDraft', JSON.stringify({ jobId: null, values: { ...draft.values, status: 'Hired' } }));
    expect(drafts.load(null)).toBeNull();
  });
});
