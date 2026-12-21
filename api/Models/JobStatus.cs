namespace JobTracker.Api.Models;

// Where you are in the application process for one job.
public enum JobStatus
{
    Applied,
    Interviewing,
    Offer,
    Rejected,
    Withdrawn
}
