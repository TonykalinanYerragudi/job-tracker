using System.Data.Common;
using System.Security.Claims;
using JobTracker.Api.Auth;
using JobTracker.Api.Data;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;

namespace JobTracker.Api.Tests;

public class UserProvisionerTests : IDisposable
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");

    public UserProvisionerTests()
    {
        _connection.Open();
        using var db = CreateDb();
        db.Database.EnsureCreated();
    }

    public void Dispose() => _connection.Dispose();

    private AppDbContext CreateDb(params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(interceptors).Options);

    private static ClaimsPrincipal Principal(string oid) =>
        new(new ClaimsIdentity([new Claim(ClaimNames.ObjectId, oid)], "Test"));

    [Fact]
    public async Task Two_first_requests_at_once_end_up_with_one_user()
    {
        // Request 1 looked up "user-a", found nothing, and is about to insert. Just before its INSERT
        // runs, the interceptor plays request 2 and inserts the same user. Request 1's insert then hits
        // the unique index on ExternalId, and it must recover by using request 2's row.
        var race = new InsertSameUserFirst("user-a");
        await using var db = CreateDb(race);
        var provisioner = new UserProvisioner(db, NullLogger<UserProvisioner>.Instance);

        var userId = await provisioner.GetOrCreateUserIdAsync(Principal("user-a"), CancellationToken.None);

        Assert.True(race.Fired);
        await using var check = CreateDb();
        var only = await check.Users.SingleAsync(); // exactly one row
        Assert.Equal("user-a", only.ExternalId);
        Assert.Equal(only.Id, userId);
    }

    [Fact]
    public async Task Existing_user_is_reused_not_duplicated()
    {
        await using var db = CreateDb();
        var first = await new UserProvisioner(db, NullLogger<UserProvisioner>.Instance)
            .GetOrCreateUserIdAsync(Principal("user-a"), CancellationToken.None);

        await using var db2 = CreateDb();
        var second = await new UserProvisioner(db2, NullLogger<UserProvisioner>.Instance)
            .GetOrCreateUserIdAsync(Principal("user-a"), CancellationToken.None);

        Assert.Equal(first, second);
        Assert.Equal(1, await db2.Users.CountAsync());
    }

    // Runs a competing INSERT of the same user right before EF's own INSERT INTO "Users".
    private sealed class InsertSameUserFirst(string externalId) : DbCommandInterceptor
    {
        public bool Fired { get; private set; }

        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            if (!Fired && command.CommandText.Contains("INSERT INTO \"Users\""))
            {
                Fired = true;
                await using var competing = command.Connection!.CreateCommand();
                competing.Transaction = command.Transaction;
                competing.CommandText = "INSERT INTO \"Users\" (\"ExternalId\", \"CreatedAt\") VALUES ($id, '2026-12-29 00:00:00')";
                competing.Parameters.Add(new SqliteParameter("$id", externalId));
                await competing.ExecuteNonQueryAsync(cancellationToken);
            }

            return result;
        }
    }
}
