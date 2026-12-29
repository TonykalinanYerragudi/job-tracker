using JobTracker.Api.Data;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;

namespace JobTracker.Api.Tests;

// Runs the real API in memory (Program.cs, middleware, policies, controllers), with two swaps:
//   - SQL Server -> an in-memory SQLite database (fresh per factory)
//   - JWT sign-in -> TestAuthHandler
public class ApiFactory : WebApplicationFactory<Program>
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");

    public ApiFactory() => _connection.Open();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // "Testing", not Development: no user-secrets (so never the Azure connection string), no startup migration.
        builder.UseEnvironment("Testing");
        // Program.cs requires a connection string. This one is never opened: the DbContext is replaced below.
        builder.UseSetting("ConnectionStrings:Default", "Server=unused;Database=unused");

        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.AddDbContext<AppDbContext>(options => options.UseSqlite(_connection));

            // Later registration wins: requests now authenticate with the test handler, not JWT.
            services.AddAuthentication(TestAuthHandler.SchemeName)
                    .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
        });
    }

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);
        using var scope = host.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreated();
        return host;
    }

    // A client that calls as the given user. scopes: null = token without an scp claim.
    public HttpClient ClientFor(string oid, string? scopes = "Jobs.ReadWrite", string? email = null, string? name = null)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.UserHeader, oid);
        if (scopes is not null) client.DefaultRequestHeaders.Add(TestAuthHandler.ScopesHeader, scopes);
        if (email is not null) client.DefaultRequestHeaders.Add(TestAuthHandler.EmailHeader, email);
        if (name is not null) client.DefaultRequestHeaders.Add(TestAuthHandler.NameHeader, name);
        return client;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing) _connection.Dispose();
    }
}
