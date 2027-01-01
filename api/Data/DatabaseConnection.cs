namespace JobTracker.Api.Data;

// Decides which connection string the API (and `dotnet ef`, which starts the same Program.cs) uses.
//
// Outside Development (Azure, tests): ConnectionStrings:Default, as always.
// In Development: ConnectionStrings:Local (the SQL Server container from compose.yaml) by default.
//   The live database (ConnectionStrings:Default) is used only with Database:UseLive=true, for example
//   `dotnet run -- --Database:UseLive=true` or `dotnet ef database update -- --Database:UseLive=true`.
//   If ConnectionStrings:Local is missing, startup fails. It never falls back to the live database.
//
// Why a separate key: in Development, user-secrets override appsettings files, so a user-secret
// ConnectionStrings:Default would always win over a local value in appsettings.Development.json.
public static class DatabaseConnection
{
    public const string LocalName = "Local";
    public const string DefaultName = "Default";
    public const string UseLiveKey = "Database:UseLive";

    public static DatabaseTarget Resolve(IConfiguration configuration, bool isDevelopment)
    {
        var useLive = !isDevelopment || configuration.GetValue<bool>(UseLiveKey);
        var name = useLive ? DefaultName : LocalName;
        var connectionString = configuration.GetConnectionString(name);

        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(isDevelopment && !useLive
                ? $"Missing connection string '{LocalName}'. Start the local database with `docker compose up -d db` and set "
                  + $"ConnectionStrings:{LocalName} with `dotnet user-secrets` (see README). To use the live database "
                  + $"on purpose, pass --{UseLiveKey}=true."
                : $"Missing connection string '{DefaultName}'.");
        }

        return new DatabaseTarget(connectionString, IsLive: useLive, Name: name);
    }
}

// IsLive: true when the string is ConnectionStrings:Default (Azure SQL in Azure, or the live database
// when chosen in Development). Never log ConnectionString; it can hold a password.
public sealed record DatabaseTarget(string ConnectionString, bool IsLive, string Name)
{
    public override string ToString() => $"{Name} (IsLive = {IsLive})";
}
