using System.Text.Json.Serialization;
using JobTracker.Api.Data;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

// Read the connection string named "Default" from appsettings (or user-secrets / env vars).
var connectionString = builder.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("Missing connection string 'Default'.");

builder.Services.AddDbContext<AppDbContext>(options =>
    // Provider call: Azure SQL (SQL Server engine). Auth details live in the connection string.
    options.UseSqlServer(connectionString));

builder.Services.AddControllers()
    .AddJsonOptions(options =>
        // Send and receive enums as text ("Applied") instead of numbers (0).
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// Generates the OpenAPI document (a machine-readable description of the API).
builder.Services.AddOpenApi();

var app = builder.Build();

// Scalar and the OpenAPI document are on in every environment for now.
// TODO: restrict to Development before real users arrive (see README "Known gaps").
app.MapOpenApi();            // serves /openapi/v1.json
app.MapScalarApiReference(); // interactive UI at /scalar/v1

// Health check for App Service and for humans. It only returns 200 and does not touch the database,
// so it stays up even when SQL is paused or unreachable.
app.MapGet("/health", () => Results.Ok(new { status = "Healthy" }));

app.UseHttpsRedirection();
app.UseAuthorization();
app.MapControllers();

app.Run();

// Lets the test project reference this app's classes.
public partial class Program;
