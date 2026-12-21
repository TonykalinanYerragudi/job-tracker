using System.ComponentModel.DataAnnotations;
using JobTracker.Api.Models;

namespace JobTracker.Api.Dtos;

// Shape of the JSON a client sends to POST and PUT.
// Validation attributes are checked automatically by [ApiController] and return 400 if they fail.
// This is a class, not a record: ASP.NET Core 10 rejects validation attributes on record
// constructor parameters, and a class with normal properties works the same everywhere.
public class JobRequest
{
    // Parameterless constructor: System.Text.Json uses it to build the object from JSON.
    public JobRequest() { }

    public JobRequest(string company, string role, JobStatus status, DateOnly appliedOn, string? notes)
    {
        Company = company;
        Role = role;
        Status = status;
        AppliedOn = appliedOn;
        Notes = notes;
    }

    [Required, MaxLength(100)]
    public string Company { get; set; } = string.Empty;

    [Required, MaxLength(100)]
    public string Role { get; set; } = string.Empty;

    public JobStatus Status { get; set; }

    public DateOnly AppliedOn { get; set; }

    [MaxLength(2000)]
    public string? Notes { get; set; }
}

// Shape of the JSON the API returns. Never expose the entity directly, so you control what leaves the API.
public record JobResponse(
    int Id,
    string Company,
    string Role,
    JobStatus Status,
    DateOnly AppliedOn,
    string? Notes,
    DateTime CreatedAt,
    DateTime UpdatedAt)
{
    public static JobResponse From(Job job) => new(
        job.Id, job.Company, job.Role, job.Status, job.AppliedOn, job.Notes, job.CreatedAt, job.UpdatedAt);
}
