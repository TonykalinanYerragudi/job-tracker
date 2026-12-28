using System.Text.Json.Serialization;
using Azure.Monitor.OpenTelemetry.AspNetCore;
using JobTracker.Api.Data;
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

// Read the connection string named "Default" from appsettings (or user-secrets / env vars).
var connectionString = builder.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("Missing connection string 'Default'.");

builder.Services.AddDbContext<AppDbContext>(options =>
    // Provider call: Azure SQL (SQL Server engine). Auth details live in the connection string.
    options.UseSqlServer(connectionString));

// Browser origins allowed to call the API, from config (AllowedOrigins).
// Dev: http://localhost:4200 (appsettings.Development.json). Production: add the Static Web Apps URL in App Service settings.
var allowedOrigins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>() ?? [];
// Headers the browser may send. Content-Type is needed for JSON bodies. The traceparent, tracestate,
// Request-Id and Request-Context headers come from the Angular Application Insights SDK, which uses them
// to link a browser request to the API request it triggers (distributed tracing).
builder.Services.AddCors(options =>
    options.AddPolicy("Frontend", policy =>
        policy.WithOrigins(allowedOrigins)
              .WithHeaders("Content-Type", "traceparent", "tracestate", "Request-Id", "Request-Context")
              .AllowAnyMethod()));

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

// Scalar and the OpenAPI document are on in every environment for now.
// TODO: restrict to Development before real users arrive (see README "Known gaps").
app.MapOpenApi();            // serves /openapi/v1.json
app.MapScalarApiReference(); // interactive UI at /scalar/v1

// /health: 200 when the API and the database both respond, 503 when the database check fails.
// Note: a paused serverless database can take 30-60 s to resume, so the first call may time out with 503.
app.MapHealthChecks("/health");

// /health/live: no database call. Use it for "is the process up?" checks, so a paused database doesn't look like an app crash.
app.MapGet("/health/live", () => Results.Ok(new { status = "Live" }));

app.UseHttpsRedirection();
app.UseCors("Frontend");  // must come before controllers and auth
app.UseAuthorization();
app.MapControllers();

// Local Docker Compose only: create or update the tables from the EF Core migrations at startup.
// Runs only in Development AND when Database:MigrateOnStartup is true (set in compose.yaml).
// The flag matters because `dotnet run` in Development points at Azure SQL too, and must not migrate it.
// Azure App Service sets neither, so nothing changes there.
if (app.Environment.IsDevelopment() && builder.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    using var scope = app.Services.CreateScope();
    scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.Migrate();
}

app.Run();

// Lets the test project reference this app's classes.
public partial class Program;
