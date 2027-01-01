using JobTracker.Api.Data;
using Microsoft.Extensions.Configuration;

namespace JobTracker.Api.Tests;

public class DatabaseConnectionTests
{
    private const string Local = "Server=local-db";
    private const string Live = "Server=live-db";

    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value)))
            .Build();

    [Fact]
    public void Development_uses_the_local_database_even_when_the_live_string_is_set()
    {
        var config = Config(("ConnectionStrings:Local", Local), ("ConnectionStrings:Default", Live));

        var target = DatabaseConnection.Resolve(config, isDevelopment: true);

        Assert.Equal(Local, target.ConnectionString);
        Assert.False(target.IsLive);
    }

    [Fact]
    public void Development_uses_the_live_database_only_when_UseLive_is_true()
    {
        var config = Config(("ConnectionStrings:Local", Local), ("ConnectionStrings:Default", Live),
            ("Database:UseLive", "true"));

        var target = DatabaseConnection.Resolve(config, isDevelopment: true);

        Assert.Equal(Live, target.ConnectionString);
        Assert.True(target.IsLive);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("false")]
    public void Development_without_a_local_string_fails_instead_of_using_the_live_one(string? useLive)
    {
        var config = Config(("ConnectionStrings:Default", Live), ("Database:UseLive", useLive));

        var error = Assert.Throws<InvalidOperationException>(() => DatabaseConnection.Resolve(config, isDevelopment: true));

        Assert.Contains("'Local'", error.Message);
        Assert.DoesNotContain(Live, error.Message);
    }

    [Fact]
    public void Outside_development_uses_the_default_string()
    {
        var config = Config(("ConnectionStrings:Local", Local), ("ConnectionStrings:Default", Live));

        var target = DatabaseConnection.Resolve(config, isDevelopment: false);

        Assert.Equal(Live, target.ConnectionString);
        Assert.True(target.IsLive);
    }

    [Fact]
    public void Outside_development_without_the_default_string_fails()
    {
        var config = Config(("ConnectionStrings:Local", Local));

        Assert.Throws<InvalidOperationException>(() => DatabaseConnection.Resolve(config, isDevelopment: false));
    }

    [Fact]
    public void ToString_never_includes_the_connection_string()
    {
        var target = DatabaseConnection.Resolve(Config(("ConnectionStrings:Local", Local)), isDevelopment: true);

        Assert.DoesNotContain(Local, target.ToString());
    }
}
