# job-tracker

Job Application Tracker (ASP.NET Core + Angular + Azure).

## Layout

- `api/`: ASP.NET Core Web API (EF Core, Azure SQL)
- `web/`: Angular app
- `tests/`: xUnit tests for the API
- `docs/`: plan and Azure setup notes
- `JobTracker.slnx`: solution file for the API and its tests

## Run the API locally

```sh
dotnet test JobTracker.slnx
cd api
dotnet run --launch-profile http    # http://localhost:5297
```

- Scalar UI: `/scalar/v1`
- Health check: `/health`
- The connection string lives in user-secrets (`ConnectionStrings:Default`), not in git.

## Known gaps

- **Scalar and OpenAPI are public in every environment.** They are enabled in Production so the API can be tested from the portal URL. Restrict them to Development (or add authentication) before real data goes in.
- **No authentication.** Anyone who can reach the API can read and change every job.
- **Azure SQL firewall allows all Azure services** (`AllowAllWindowsAzureIps`, 0.0.0.0). Tighten this with a private endpoint or VNet rules.
- **Migrations are manual.** Run `dotnet ef database update` from `api/` after changing the model. They do not run at startup.
- **Free serverless database auto-pauses.** The first request after an idle period can take about a minute.
- **Resources are not in `rg-tracker-dev` yet.** The SQL server and App Service are in `rg-learning`.
- **Development settings file is ignored by git.** A fresh clone needs its own `appsettings.Development.json` or user-secrets setup.
