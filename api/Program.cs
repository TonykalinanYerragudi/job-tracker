using System.Text.Json.Serialization;
using JobTracker.Api.Data;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

// Read the connection string named "Default" from appsettings (or user-secrets / env vars).
var connectionString = builder.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("Missing connection string 'Default'.");

builder.Services.AddDbContext<AppDbContext>(options =>
    // Provider call: today SQLite. Next step, swap this one line for UseSqlServer(connectionString).
    options.UseSqlite(connectionString));

builder.Services.AddControllers()
    .AddJsonOptions(options =>
        // Send and receive enums as text ("Applied") instead of numbers (0).
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// Generates the OpenAPI document (a machine-readable description of the API).
builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();          // serves /openapi/v1.json
    app.MapScalarApiReference(); // interactive UI at /scalar/v1
}

app.UseHttpsRedirection();
app.UseAuthorization();
app.MapControllers();

app.Run();

// Lets the test project reference this app's classes.
public partial class Program;
