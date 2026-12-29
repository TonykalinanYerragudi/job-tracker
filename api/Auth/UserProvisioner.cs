using System.Security.Claims;
using JobTracker.Api.Data;
using JobTracker.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace JobTracker.Api.Auth;

// Turns the signed-in person (the token's "oid" claim) into a row in the Users table,
// creating it on their first request. Registered per request (scoped), like AppDbContext.
public class UserProvisioner(AppDbContext db, ILogger<UserProvisioner> logger)
{
    private int? _cachedUserId; // one lookup per request, even if called twice

    // Returns Users.Id for the signed-in person, creating the row if it does not exist yet.
    // The JobsReadWrite policy guarantees the "oid" claim is present before a controller runs.
    public async Task<int> GetOrCreateUserIdAsync(ClaimsPrincipal principal, CancellationToken ct)
    {
        if (_cachedUserId is int cached)
        {
            return cached;
        }

        var externalId = principal.FindFirstValue(ClaimNames.ObjectId)
            ?? throw new InvalidOperationException("The token has no oid claim.");

        var existingId = await FindUserIdAsync(externalId, ct);
        if (existingId is int id)
        {
            return (_cachedUserId = id).Value;
        }

        var user = new User
        {
            ExternalId = externalId,
            Email = Truncate(principal.FindFirstValue(ClaimNames.Email), 320),
            DisplayName = Truncate(principal.FindFirstValue(ClaimNames.Name), 200),
            CreatedAt = DateTime.UtcNow
        };
        db.Users.Add(user);

        try
        {
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Created user {UserId}", user.Id);
            return (_cachedUserId = user.Id).Value;
        }
        catch (DbUpdateException)
        {
            // Two first requests arrived together: both looked, both found nothing, both inserted.
            // The unique index on ExternalId let only one insert through. We are the other one,
            // so forget our failed row and use the one that won.
            db.Entry(user).State = EntityState.Detached;

            var winnerId = await FindUserIdAsync(externalId, ct);
            if (winnerId is null)
            {
                throw; // a different failure, not the race: let it surface as a 500
            }

            logger.LogInformation("User {UserId} was created by a parallel request", winnerId);
            return (_cachedUserId = winnerId).Value;
        }
    }

    private Task<int?> FindUserIdAsync(string externalId, CancellationToken ct) =>
        db.Users
          .AsNoTracking()
          .Where(u => u.ExternalId == externalId)
          .Select(u => (int?)u.Id)
          .FirstOrDefaultAsync(ct);

    private static string? Truncate(string? value, int maxLength) =>
        string.IsNullOrWhiteSpace(value) ? null
        : value.Length <= maxLength ? value
        : value[..maxLength];
}
