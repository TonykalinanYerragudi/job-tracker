// Mirrors api/Models/JobStatus.cs. The API sends and expects these exact strings.
export const JOB_STATUSES = ['Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

// Mirrors api/Dtos/JobDtos.cs (JobResponse). The API returns camelCase JSON.
export interface Job {
  id: number;
  company: string;
  role: string;
  status: JobStatus;
  appliedOn: string; // "yyyy-MM-dd" (C# DateOnly)
  notes: string | null;
  createdAt: string; // UTC ISO string, ends with "Z"
  updatedAt: string;
}

// Mirrors api/Dtos/JobDtos.cs (JobRequest): body for POST and PUT.
export interface JobRequest {
  company: string;
  role: string;
  status: JobStatus;
  appliedOn: string;
  notes: string | null;
}

// Same limits as the [Required] and [MaxLength] attributes on the API DTO.
export const JOB_LIMITS = {
  companyMax: 100,
  roleMax: 100,
  notesMax: 2000
} as const;
