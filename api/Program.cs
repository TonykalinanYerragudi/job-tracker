using System.Text.Json.Serialization;
using Azure.Monitor.OpenTelemetry.AspNetCore;
using JobTracker.Api.Auth;
using JobTracker.Api.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

// Application Insights through Azure Monitor's OpenTelemetry distro. It only turns on when
// APPLICATIONINSIGHTS_CONNECTION_STRING is set (App Service has it), so local runs and tests send nothing.
// The distro reads that variable itself; it collects requests, dependencies (SQL calls), and ILogger logs.
if (!string.IsNullOrWhiteSpace(builder.Configuration["APPLICATIONINSIGHTS_CONNECTION_STRING"]))
{
    builder.Services.AddOpenTelemetry().UseAzureMonitor();
}

// Pick the connection string. Azure: "Default". Development (dotnet run, dotnet ef, Compose): "Local", the
// SQL Server container, unless Database:UseLive=true asks for the live database. See DatabaseConnection.cs.
var database = DatabaseConnection.Resolve(builder.Configuration, builder.Environment.IsDevelopment());

builder.Services.AddDbContext<AppDbContext>(options =>
    // Provider call: Azure SQL (SQL Server engine). Auth details live in the connection string.
    options.UseSqlServer(database.ConnectionString));

// Browser origins allowed to call the API, from config (AllowedOrigins).
// Dev: http://localhost:4200 (appsettings.Development.json). Production: add the Static Web Apps URL in App Service settings.
var allowedOrigins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>() ?? [];
// Headers the browser may send. Content-Type is needed for JSON bodies. Authorization carries the
// "Bearer <token>" sign-in token. The traceparent, tracestate,
// Request-Id and Request-Context headers come from the Angular Application Insights SDK, which uses them
// to link a browser request to the API request it triggers (distributed tracing).
builder.Services.AddCors(options =>
    options.AddPolicy("Frontend", policy =>
        policy.WithOrigins(allowedOrigins)
              .WithHeaders("Content-Type", "Authorization", "traceparent", "tracestate", "Request-Id", "Request-Context")
              .AllowAnyMethod()));

// Sign-in with Microsoft Entra External ID. The Angular app signs the user in and sends an access
// token (a JWT) in the Authorization header. This API never sees a password; it only checks the token.
var entra = builder.Configuration.GetSection(EntraExternalIdOptions.SectionName).Get<EntraExternalIdOptions>()
    ?? new EntraExternalIdOptions();
if (string.IsNullOrWhiteSpace(entra.Authority) || string.IsNullOrWhiteSpace(entra.Audience)
    || string.IsNullOrWhiteSpace(entra.RequiredScope))
{
    throw new InvalidOperationException(
        $"Missing {EntraExternalIdOptions.SectionName}:Authority, :Audience or :RequiredScope.");
}

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        // At startup (lazily, on the first request) the handler downloads
        // {Authority}/.well-known/openid-configuration. That metadata document gives:
        //   - "issuer": the only issuer we accept (checked against the token's "iss" claim)
        //   - "jwks_uri": the tenant's public signing keys (checked against the token's signature)
        // Keys are refreshed automatically when Entra rotates them.
        options.Authority = entra.Authority;
        options.Audience = entra.Audience;
        options.RequireHttpsMetadata = true;

        // Keep claim names as in the token ("oid", "scp") instead of renaming them to long URLs.
        options.MapInboundClaims = false;

        // Spelled out so it is clear what is checked. These are already the defaults.
        options.TokenValidationParameters.ValidateIssuer = true;           // "iss" = issuer from the metadata
        options.TokenValidationParameters.ValidateAudience = true;         // "aud" = this API's client ID
        options.TokenValidationParameters.ValidateLifetime = true;         // "exp"/"nbf": not expired, not early
        options.TokenValidationParameters.ValidateIssuerSigningKey = true; // signature made by a tenant key
        options.TokenValidationParameters.RequireSignedTokens = true;
        options.TokenValidationParameters.RequireExpirationTime = true;
        options.TokenValidationParameters.NameClaimType = ClaimNames.Name;
    });

builder.Services.AddAuthorization(options =>
{
    // Jobs endpoints: a valid token that carries the required scope and identifies a user.
    // No token or a bad token -> 401. Valid token without the scope -> 403.
    options.AddPolicy(AuthPolicies.JobsReadWrite, policy => policy
        .RequireAuthenticatedUser()
        .RequireClaim(ClaimNames.ObjectId)
        .RequireAssertion(context =>
            // "scp" is one space-separated string, e.g. "Jobs.ReadWrite openid".
            context.User.FindAll(ClaimNames.Scope)
                .SelectMany(c => c.Value.Split(' ', StringSplitOptions.RemoveEmptyEntries))
                .Contains(entra.RequiredScope, StringComparer.Ordinal)));

    // Safe default: any endpoint without its own rule needs a signed-in user.
    // Public endpoints (health, OpenAPI) opt out with AllowAnonymous() below.
    options.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();
});

builder.Services.AddScoped<UserProvisioner>();

builder.Services.AddControllers()
    .AddJsonOptions(options =>
        // Send and receive enums as text ("Applied") instead of numbers (0).
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// Generates the OpenAPI document (a machine-readable description of the API).
builder.Services.AddOpenApi();

// Health checks. AddDbContextCheck runs a tiny query against Azure SQL on each /health call,
// so /health tells you when the database is the problem.
builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>(name: "database");

var app = builder.Build();

// Say which database this run uses (the name only, never the connection string), so a run against
// the live database is easy to spot in the console: Information for local, Warning for live.
if (app.Environment.IsDevelopment())
{
    app.Logger.Log(database.IsLive ? LogLevel.Warning : LogLevel.Information,
        "Database: ConnectionStrings:{ConnectionName} ({DatabaseTarget})",
        database.Name, database.IsLive ? "LIVE database" : "local database");
}

// Scalar and the OpenAPI document are on in every environment for now.
// TODO: restrict to Development before real users arrive (see README "Known gaps").
app.MapOpenApi().AllowAnonymous();            // serves /openapi/v1.json
app.MapScalarApiReference().AllowAnonymous(); // interactive UI at /scalar/v1

// Health endpoints stay open (AllowAnonymous): Container Apps probes call them without a token.
// /health: 200 when the API and the database both respond, 503 when the database check fails.
// Note: a paused serverless database can take 30-60 s to resume, so the first call may time out with 503.
app.MapHealthChecks("/health").AllowAnonymous();

// /health/live: no database call. Use it for "is the process up?" checks, so a paused database doesn't look like an app crash.
app.MapGet("/health/live", () => Results.Ok(new { status = "Live" })).AllowAnonymous();

app.UseHttpsRedirection();
app.UseCors("Frontend");  // must come before controllers and auth
app.UseAuthentication();  // reads and checks the token, sets HttpContext.User
app.UseAuthorization();   // applies [Authorize] policies and the fallback policy
app.MapControllers();

// Local Docker Compose only: create or update the tables from the EF Core migrations at startup.
// Runs only in Development, when Database:MigrateOnStartup is true (set in compose.yaml), and never
// against the live database (Database:UseLive). Azure sets neither flag, so nothing changes there.
if (app.Environment.IsDevelopment() && !database.IsLive
    && builder.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    using var scope = app.Services.CreateScope();
    scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.Migrate();
}

app.Run();

// Lets the test project reference this app's classes.
public partial class Program;
