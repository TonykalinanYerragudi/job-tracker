using JobTracker.Api.Auth;
using JobTracker.Api.Data;
using JobTracker.Api.Dtos;
using JobTracker.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace JobTracker.Api.Controllers;

// [ApiController] turns on automatic 400 responses when DTO validation fails,
// and reads request bodies from JSON.
// [Route] sets the base URL: api/jobs (the [controller] token becomes "jobs").
// [Authorize] with the JobsReadWrite policy: no valid token -> 401, valid token without the
// Jobs.ReadWrite scope -> 403. Every action below only ever sees the caller's own jobs:
// MyJobs() filters on UserId, so another user's job looks exactly like a missing one (404).
[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = AuthPolicies.JobsReadWrite)]
// ILogger<T> writes log lines. The {Placeholders} are named fields: Application Insights stores them
// as properties, so you can filter on JobId or Company in KQL. Never log Notes (free text, may be private).
public class JobsController(AppDbContext db, UserProvisioner users, ILogger<JobsController> logger) : ControllerBase
{
    // The signed-in user's Users.Id, from the token (created on their first request).
    // Never taken from the request body or URL.
    private Task<int> CurrentUserIdAsync(CancellationToken ct) => users.GetOrCreateUserIdAsync(User, ct);

    // Starting point for every query: only this user's jobs.
    private IQueryable<Job> MyJobs(int userId) => db.Jobs.Where(j => j.UserId == userId);

    // GET api/jobs
    [HttpGet]
    public async Task<ActionResult<IEnumerable<JobResponse>>> GetAll(CancellationToken ct)
    {
        var userId = await CurrentUserIdAsync(ct);
        var jobs = await MyJobs(userId)
            .AsNoTracking() // read-only query: skip EF's change tracking for speed
            .OrderByDescending(j => j.AppliedOn)
            .Select(j => JobResponse.From(j))
            .ToListAsync(ct);

        return Ok(jobs);
    }

    // GET api/jobs/5
    [HttpGet("{id:int}", Name = "GetJob")]
    public async Task<ActionResult<JobResponse>> GetById(int id, CancellationToken ct)
    {
        var userId = await CurrentUserIdAsync(ct);
        var job = await MyJobs(userId).AsNoTracking().FirstOrDefaultAsync(j => j.Id == id, ct);
        return job is null ? NotFound() : Ok(JobResponse.From(job));
    }

    // POST api/jobs -> 201 Created with a Location header pointing at GET api/jobs/{id}
    [HttpPost]
    public async Task<ActionResult<JobResponse>> Create(JobRequest request, CancellationToken ct)
    {
        var userId = await CurrentUserIdAsync(ct);
        var now = DateTime.UtcNow;
        var job = new Job
        {
            UserId = userId, // owner comes from the token; JobRequest has no UserId field
            Company = request.Company,
            Role = request.Role,
            Status = request.Status,
            AppliedOn = request.AppliedOn,
            Notes = request.Notes,
            CreatedAt = now,
            UpdatedAt = now
        };

        db.Jobs.Add(job);
        await db.SaveChangesAsync(ct); // generates the Id

        logger.LogInformation("Created job {JobId} for {Company} by user {UserId}", job.Id, job.Company, userId);
        return CreatedAtRoute("GetJob", new { id = job.Id }, JobResponse.From(job));
    }

    // PUT api/jobs/5 -> 204 No Content on success
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, JobRequest request, CancellationToken ct)
    {
        var userId = await CurrentUserIdAsync(ct);
        var job = await MyJobs(userId).FirstOrDefaultAsync(j => j.Id == id, ct); // tracked, so we can change it
        if (job is null)
        {
            logger.LogWarning("Update failed: job {JobId} not found for user {UserId}", id, userId);
            return NotFound();
        }

        job.Company = request.Company;
        job.Role = request.Role;
        job.Status = request.Status;
        job.AppliedOn = request.AppliedOn;
        job.Notes = request.Notes;
        job.UpdatedAt = DateTime.UtcNow;

        await db.SaveChangesAsync(ct); // EF generates an UPDATE for the changed columns

        logger.LogInformation("Updated job {JobId} for {Company} by user {UserId}", job.Id, job.Company, userId);
        return NoContent();
    }

    // DELETE api/jobs/5 -> 204 No Content on success
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var userId = await CurrentUserIdAsync(ct);
        var job = await MyJobs(userId).FirstOrDefaultAsync(j => j.Id == id, ct);
        if (job is null)
        {
            logger.LogWarning("Delete failed: job {JobId} not found for user {UserId}", id, userId);
            return NotFound();
        }

        db.Jobs.Remove(job);
        await db.SaveChangesAsync(ct);

        logger.LogInformation("Deleted job {JobId} for {Company} by user {UserId}", job.Id, job.Company, userId);
        return NoContent();
    }
}
