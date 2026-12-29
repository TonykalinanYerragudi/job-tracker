using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using JobTracker.Api.Data;
using JobTracker.Api.Dtos;
using JobTracker.Api.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace JobTracker.Api.Tests;

// End-to-end tests through HTTP: sign-in rules (401/403) and per-user isolation.
public class AuthorizationTests : IDisposable
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private static JobRequest SampleRequest(string company = "Contoso") =>
        new(company, "Developer", JobStatus.Applied, new DateOnly(2026, 12, 1), "Private note");

    private static async Task<JobResponse> CreateJobAsync(HttpClient client, string company = "Contoso")
    {
        var response = await client.PostAsJsonAsync("/api/jobs", SampleRequest(company), Json);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JobResponse>(Json))!;
    }

    private static HttpRequestMessage Request(string method, string url) => new(new HttpMethod(method), url)
    {
        Content = method is "POST" or "PUT" ? JsonContent.Create(SampleRequest(), options: Json) : null
    };

    public static TheoryData<string, string> JobEndpoints => new()
    {
        { "GET", "/api/jobs" },
        { "GET", "/api/jobs/1" },
        { "POST", "/api/jobs" },
        { "PUT", "/api/jobs/1" },
        { "DELETE", "/api/jobs/1" },
    };

    [Theory]
    [MemberData(nameof(JobEndpoints))]
    public async Task No_token_returns_401(string method, string url)
    {
        var client = _factory.CreateClient(); // no X-Test-User header = no token

        var response = await client.SendAsync(Request(method, url));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [MemberData(nameof(JobEndpoints))]
    public async Task Token_without_the_scope_returns_403(string method, string url)
    {
        var client = _factory.ClientFor("user-a", scopes: "openid profile");

        var response = await client.SendAsync(Request(method, url));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Token_with_no_scp_claim_at_all_returns_403()
    {
        var client = _factory.ClientFor("user-a", scopes: null);

        var response = await client.GetAsync("/api/jobs");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Scope_is_found_among_several_space_separated_scopes()
    {
        var client = _factory.ClientFor("user-a", scopes: "openid Jobs.ReadWrite profile");

        var response = await client.GetAsync("/api/jobs");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData("/health")]
    [InlineData("/health/live")]
    public async Task Health_endpoints_need_no_token(string url)
    {
        var response = await _factory.CreateClient().GetAsync(url);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task User_B_cannot_list_read_edit_or_delete_user_As_job()
    {
        var alice = _factory.ClientFor("user-a");
        var bob = _factory.ClientFor("user-b");
        var job = await CreateJobAsync(alice);

        // List: B sees nothing.
        var bobsList = await bob.GetFromJsonAsync<List<JobResponse>>("/api/jobs", Json);
        Assert.Empty(bobsList!);

        // Read, edit, delete: 404, exactly as if the job did not exist (B learns nothing about it).
        Assert.Equal(HttpStatusCode.NotFound, (await bob.GetAsync($"/api/jobs/{job.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await bob.PutAsJsonAsync($"/api/jobs/{job.Id}", SampleRequest("Hacked"), Json)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bob.DeleteAsync($"/api/jobs/{job.Id}")).StatusCode);

        // A's job is still there and unchanged.
        var stillThere = await alice.GetFromJsonAsync<JobResponse>($"/api/jobs/{job.Id}", Json);
        Assert.Equal("Contoso", stillThere!.Company);
    }

    [Fact]
    public async Task Each_user_lists_only_their_own_jobs()
    {
        var alice = _factory.ClientFor("user-a");
        var bob = _factory.ClientFor("user-b");
        await CreateJobAsync(alice, "Alice Co");
        await CreateJobAsync(bob, "Bob Co");

        var alicesJobs = await alice.GetFromJsonAsync<List<JobResponse>>("/api/jobs", Json);
        var bobsJobs = await bob.GetFromJsonAsync<List<JobResponse>>("/api/jobs", Json);

        Assert.Equal(["Alice Co"], alicesJobs!.Select(j => j.Company));
        Assert.Equal(["Bob Co"], bobsJobs!.Select(j => j.Company));
    }

    [Fact]
    public async Task A_userId_in_the_request_body_is_ignored()
    {
        var alice = _factory.ClientFor("user-a");
        var bob = _factory.ClientFor("user-b");
        await bob.GetAsync("/api/jobs"); // creates B's user row
        var bobsUserId = await WithDbAsync(db => db.Users.Where(u => u.ExternalId == "user-b").Select(u => u.Id).SingleAsync());

        // A tries to create a job owned by B.
        var body = new { company = "Sneaky", role = "Dev", status = "Applied", appliedOn = "2026-12-01", userId = bobsUserId };
        var response = await alice.PostAsJsonAsync("/api/jobs", body);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Empty((await bob.GetFromJsonAsync<List<JobResponse>>("/api/jobs", Json))!);
        Assert.Single((await alice.GetFromJsonAsync<List<JobResponse>>("/api/jobs", Json))!);
    }

    [Fact]
    public async Task First_request_creates_the_user_from_the_token()
    {
        var client = _factory.ClientFor("user-a", email: "a@example.com", name: "Alice");

        await client.GetAsync("/api/jobs");
        await client.GetAsync("/api/jobs"); // second request reuses the row

        var user = await WithDbAsync(db => db.Users.SingleAsync());
        Assert.Equal("user-a", user.ExternalId);
        Assert.Equal("a@example.com", user.Email);
        Assert.Equal("Alice", user.DisplayName);
        Assert.Equal(DateTimeKind.Utc, user.CreatedAt.Kind);
    }

    [Fact]
    public async Task First_request_works_when_email_and_name_are_missing()
    {
        var client = _factory.ClientFor("user-a"); // only oid and scp

        var response = await client.GetAsync("/api/jobs");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var user = await WithDbAsync(db => db.Users.SingleAsync());
        Assert.Null(user.Email);
        Assert.Null(user.DisplayName);
    }

    [Fact]
    public void Real_JWT_settings_check_signature_issuer_audience_and_expiry()
    {
        // The JWT handler is replaced in these tests, but its settings from Program.cs are still registered.
        var options = _factory.Services.GetRequiredService<IOptionsMonitor<JwtBearerOptions>>()
            .Get(JwtBearerDefaults.AuthenticationScheme);
        var tvp = options.TokenValidationParameters;

        Assert.Equal("https://jobtrackertony01.ciamlogin.com/0139141f-69dc-49bc-8dad-1eb1845f68ce/v2.0", options.Authority);
        Assert.Equal("d7b1970c-700c-44f4-bd04-da0ebd4c9dcf", options.Audience);
        Assert.True(options.RequireHttpsMetadata);
        Assert.False(options.MapInboundClaims);
        Assert.True(tvp.ValidateIssuer);
        Assert.True(tvp.ValidateAudience);
        Assert.True(tvp.ValidateLifetime);
        Assert.True(tvp.ValidateIssuerSigningKey);
        Assert.True(tvp.RequireSignedTokens);
        Assert.True(tvp.RequireExpirationTime);
    }

    private async Task<T> WithDbAsync<T>(Func<AppDbContext, Task<T>> query)
    {
        using var scope = _factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
