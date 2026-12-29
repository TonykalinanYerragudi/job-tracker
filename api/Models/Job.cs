using System.ComponentModel.DataAnnotations;

namespace JobTracker.Api.Models;

// One row in the Jobs table. EF Core maps each property to a column.
public class Job
{
    public int Id { get; set; }

    // Owner of this job (Users.Id). Always set by the API from the signed-in user, never from the request body.
    public int UserId { get; set; }

    [Required, MaxLength(100)]
    public string Company { get; set; } = string.Empty;

    [Required, MaxLength(100)]
    public string Role { get; set; } = string.Empty;

    public JobStatus Status { get; set; } = JobStatus.Applied;

    public DateOnly AppliedOn { get; set; }

    [MaxLength(2000)]
    public string? Notes { get; set; }

    // Always stored in UTC.
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}
