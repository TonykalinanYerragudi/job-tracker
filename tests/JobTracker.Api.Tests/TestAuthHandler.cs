using System.Security.Claims;
using System.Text.Encodings.Web;
using JobTracker.Api.Auth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace JobTracker.Api.Tests;

// Stands in for the JWT handler in tests, so no real tokens or network calls are needed.
// The test says who is calling with headers instead of a token:
//   X-Test-User:   the "oid" claim. No header = not signed in (like a request without a token).
//   X-Test-Scopes: the "scp" claim (space-separated), e.g. "Jobs.ReadWrite".
//   X-Test-Email, X-Test-Name: optional "email" and "name" claims.
// Everything after sign-in (policies, the scope check, user creation, filtering) is the real app code.
public class TestAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Test";
    public const string UserHeader = "X-Test-User";
    public const string ScopesHeader = "X-Test-Scopes";
    public const string EmailHeader = "X-Test-Email";
    public const string NameHeader = "X-Test-Name";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(UserHeader, out var oid))
        {
            return Task.FromResult(AuthenticateResult.NoResult()); // anonymous -> policies return 401
        }

        var claims = new List<Claim> { new(ClaimNames.ObjectId, oid.ToString()) };
        AddIfPresent(claims, ScopesHeader, ClaimNames.Scope);
        AddIfPresent(claims, EmailHeader, ClaimNames.Email);
        AddIfPresent(claims, NameHeader, ClaimNames.Name);

        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, SchemeName));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, SchemeName)));
    }

    private void AddIfPresent(List<Claim> claims, string header, string claimType)
    {
        if (Request.Headers.TryGetValue(header, out var value))
        {
            claims.Add(new Claim(claimType, value.ToString()));
        }
    }
}
