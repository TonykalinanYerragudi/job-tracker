using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using JobTracker.Api.Auth;
using JobTracker.Api.Controllers;
using JobTracker.Api.Data;
using JobTracker.Api.Dtos;
using JobTracker.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace JobTracker.Api.Tests;

// Each test gets a fresh database. The in-memory SQLite database lives only as long as the
// connection stays open, so we keep the connection open for the whole test and close it in Dispose.
public class JobsControllerTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly AppDbContext _db;
    private readonly JobsController _controller;

    public JobsControllerTests()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        _connection.Open();

        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;
        _db = new AppDbContext(options);
        _db.Database.EnsureCreated(); // builds the tables from the model (tests skip migrations)

        // The controller runs as a signed-in user: a principal with an "oid" claim, as a real token would give.
        // Sign-in itself (401/403) is tested end to end in AuthorizationTests.
        var users = new UserProvisioner(_db, NullLogger<UserProvisioner>.Instance);
        _controller = new JobsController(_db, users, NullLogger<JobsController>.Instance) // logs are discarded in tests
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimNames.ObjectId, "user-a")], "Test"))
                }
            }
        };
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private static JobRequest SampleRequest(string company = "Contoso", string role = "Developer") =>
        new(company, role, JobStatus.Applied, new DateOnly(2026, 12, 1), "Referred by a friend");

    [Fact]
    public async Task Create_returns_201_with_route_to_the_new_job()
    {
        var result = await _controller.Create(SampleRequest(), CancellationToken.None);

        var created = Assert.IsType<CreatedAtRouteResult>(result.Result);
        Assert.Equal("GetJob", created.RouteName);
        Assert.Equal(1, created.RouteValues!["id"]);

        var body = Assert.IsType<JobResponse>(created.Value);
        Assert.Equal("Contoso", body.Company);
        Assert.Equal(JobStatus.Applied, body.Status);
    }

    [Fact]
    public async Task Create_sets_CreatedAt_and_UpdatedAt_in_UTC()
    {
        var before = DateTime.UtcNow;

        await _controller.Create(SampleRequest(), CancellationToken.None);

        var job = await _db.Jobs.SingleAsync();
        Assert.True(job.CreatedAt >= before && job.CreatedAt <= DateTime.UtcNow);
        Assert.Equal(job.CreatedAt, job.UpdatedAt);
    }

    [Fact]
    public async Task Timestamps_read_back_from_database_are_still_marked_as_UTC()
    {
        await _controller.Create(SampleRequest(), CancellationToken.None);

        // AsNoTracking forces a fresh read from SQLite rather than EF's in-memory copy.
        var job = await _db.Jobs.AsNoTracking().SingleAsync();

        Assert.Equal(DateTimeKind.Utc, job.CreatedAt.Kind);
        Assert.Equal(DateTimeKind.Utc, job.UpdatedAt.Kind);
    }

    [Fact]
    public async Task GetById_returns_404_when_job_does_not_exist()
    {
        var result = await _controller.GetById(999, CancellationToken.None);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task GetById_returns_200_with_the_job()
    {
        await _controller.Create(SampleRequest("Fabrikam"), CancellationToken.None);

        var result = await _controller.GetById(1, CancellationToken.None);

        var ok = Assert.IsType<OkObjectResult>(result.Result);
        var body = Assert.IsType<JobResponse>(ok.Value);
        Assert.Equal("Fabrikam", body.Company);
    }

    [Fact]
    public async Task GetAll_returns_newest_application_first()
    {
        await _controller.Create(new JobRequest("Old", "Dev", JobStatus.Applied, new DateOnly(2026, 1, 1), null), CancellationToken.None);
        await _controller.Create(new JobRequest("New", "Dev", JobStatus.Applied, new DateOnly(2026, 6, 1), null), CancellationToken.None);

        var result = await _controller.GetAll(CancellationToken.None);

        var ok = Assert.IsType<OkObjectResult>(result.Result);
        var list = Assert.IsAssignableFrom<IEnumerable<JobResponse>>(ok.Value).ToList();
        Assert.Equal(["New", "Old"], list.Select(j => j.Company));
    }

    [Fact]
    public async Task Update_returns_404_when_job_does_not_exist()
    {
        var result = await _controller.Update(999, SampleRequest(), CancellationToken.None);

        Assert.IsType<NotFoundResult>(result);
    }

    [Fact]
    public async Task Update_returns_204_changes_fields_and_bumps_UpdatedAt()
    {
        await _controller.Create(SampleRequest(), CancellationToken.None);
        var original = await _db.Jobs.AsNoTracking().SingleAsync();

        await Task.Delay(10); // make sure the clock has moved on
        var update = new JobRequest("Contoso", "Senior Developer", JobStatus.Interviewing, new DateOnly(2026, 12, 1), null);
        var result = await _controller.Update(1, update, CancellationToken.None);

        Assert.IsType<NoContentResult>(result);
        var updated = await _db.Jobs.AsNoTracking().SingleAsync();
        Assert.Equal("Senior Developer", updated.Role);
        Assert.Equal(JobStatus.Interviewing, updated.Status);
        Assert.Null(updated.Notes);
        Assert.Equal(original.CreatedAt, updated.CreatedAt);
        Assert.True(updated.UpdatedAt > original.UpdatedAt);
    }

    [Fact]
    public async Task Delete_returns_404_when_job_does_not_exist()
    {
        var result = await _controller.Delete(999, CancellationToken.None);

        Assert.IsType<NotFoundResult>(result);
    }

    [Fact]
    public async Task Delete_returns_204_and_removes_the_job()
    {
        await _controller.Create(SampleRequest(), CancellationToken.None);

        var result = await _controller.Delete(1, CancellationToken.None);

        Assert.IsType<NoContentResult>(result);
        Assert.False(await _db.Jobs.AnyAsync());
    }

    [Theory]
    [InlineData("", "Developer", false)]          // Company is required
    [InlineData("Contoso", "", false)]            // Role is required
    [InlineData("Contoso", "Developer", true)]
    public void Request_validation_rejects_missing_required_fields(string company, string role, bool expectedValid)
    {
        var request = new JobRequest(company, role, JobStatus.Applied, new DateOnly(2026, 1, 1), null);
        var results = new List<ValidationResult>();

        var valid = Validator.TryValidateObject(request, new ValidationContext(request), results, validateAllProperties: true);

        Assert.Equal(expectedValid, valid);
    }

    [Fact]
    public void Request_validation_rejects_company_longer_than_100_characters()
    {
        var request = SampleRequest(company: new string('x', 101));

        var valid = Validator.TryValidateObject(request, new ValidationContext(request), null, validateAllProperties: true);

        Assert.False(valid);
    }
}
