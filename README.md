# Job Tracker

A small web app for tracking job applications: company, role, status (Applied, Interviewing, Offer, Rejected, Withdrawn), date applied, and notes. You can list, filter by status, add, edit, and delete applications.

It is a learning project for building and running an ASP.NET Core API and an Angular app on Azure, with CI/CD from GitHub. The plan is in [docs/PLAN.md](docs/PLAN.md).

## Architecture

```mermaid
flowchart LR
  user([Browser])
  subgraph Azure
    swa[Static Web Apps<br/>Angular UI]
    api[App Service<br/>ASP.NET Core API]
    sql[(Azure SQL<br/>serverless database)]
    ai[Application Insights]
  end
  gh[GitHub Actions]

  user -- "HTML, JS, CSS" --> swa
  user -- "JSON over HTTPS (CORS)" --> api
  user -- "page views, failed calls, trace IDs" --> ai
  api -- "SQL over TLS, Entra managed identity" --> sql
  api -- "requests, SQL calls, logs" --> ai
  gh -- "deployment token" --> swa
  gh -- "OIDC login, then zip deploy" --> api
```

The browser loads the UI from Static Web Apps. The UI calls the API on App Service directly, and the API allows only the UI's origins (CORS). The API reads and writes Azure SQL with its managed identity, so there is no password. Both the API and the browser send telemetry to Application Insights.

## Azure services

| Service | Used for | Why this one |
|---|---|---|
| App Service | Hosts the ASP.NET Core API | Runs .NET without managing servers. Supports managed identity and app settings. |
| Static Web Apps | Hosts the Angular build | Free tier for static sites. Deploys from GitHub. Serves `index.html` for deep links through `navigationFallback`. |
| Azure SQL Database (serverless) | Stores jobs | A real SQL Server engine. Serverless and free-offer tiers keep the cost low, at the price of auto-pausing. |
| Application Insights | Logs, requests, SQL calls, page views, failed HTTP calls | Built into Azure, with queries in the portal. Works with OpenTelemetry on the API and the JavaScript SDK in the browser. |
| Microsoft Entra ID | Managed identity (App Service to SQL) and OIDC federation (GitHub to Azure) | No passwords or client secrets stored for database access or deployment. |
| GitHub Actions | Builds, tests, and deploys on push to `main` | Lives next to the code. Uses OIDC for Azure login. |

Target resource group: `rg-tracker-dev`, tagged `project=tracker` and `env=dev`. Not every resource is there yet (see Known gaps).

## Run it locally

You need the .NET 10 SDK, Node.js (current LTS), and the Azure CLI.

1. **Database access.** Sign in with `az login`. Store the API's connection string in user-secrets. It is not in git. See [docs/AZURE-SQL.md](docs/AZURE-SQL.md) for the setup. Your Entra account needs access to the database.

   ```sh
   cd api
   dotnet user-secrets set "ConnectionStrings:Default" "<connection string>"
   ```

2. **Apply migrations** (run once, and again after model changes):

   ```sh
   cd api
   dotnet tool restore
   dotnet ef database update
   ```

3. **Start the API** on http://localhost:5297:

   ```sh
   cd api
   dotnet run --launch-profile http
   ```

   - Scalar UI: http://localhost:5297/scalar/v1
   - Health: http://localhost:5297/health (checks the database) and `/health/live` (no database call)

4. **Start the UI** on http://localhost:4200. It calls the API at `http://localhost:5297`:

   ```sh
   cd web
   npm install
   npm start
   ```

Telemetry is off locally. The API only sends to Application Insights when `APPLICATIONINSIGHTS_CONNECTION_STRING` is set, and the UI's connection string is empty in `environment.ts`.

### Tests and checks

```sh
dotnet test JobTracker.slnx                              # API tests (xUnit, SQLite in memory)
cd web && npm test -- --watch=false                      # UI tests (Vitest)
cd web && npm run build -- --configuration production   # production build
```

## How it is deployed

**API: `.github/workflows/api.yml`.** Runs on a push to `main` that changes `api/`, `tests/`, or the workflow file, or by hand.

1. **Build job:** restore, build, test, publish, and upload the publish folder as an artifact. No Azure access in this job.
2. **Deploy job** (only after the build passes): logs in to Azure with OIDC (`azure/login@v2`, using the repository secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID`). No client secret is stored. Then it deploys the publish folder to App Service with `azure/webapps-deploy@v3`.

**UI: `.github/workflows/azure-static-web-apps-proud-sky-0e81ca800.yml`.** Runs on a push to `main` or a pull request that changes `web/` or the workflow file.

- The Static Web Apps deploy action builds `./web`. The Angular default configuration is `production`, so the build uses `environment.production.ts` (the API URL).
- It uploads `dist/web/browser`. The deployment token is in the repository secret `AZURE_STATIC_WEB_APPS_API_TOKEN_PROUD_SKY_0E81CA800`.
- Closing a pull request removes its preview environment.

**Settings set in Azure (not in git):**

- App Service `ConnectionStrings__Default`: the Azure SQL connection string with managed identity (see [docs/AZURE-SQL.md](docs/AZURE-SQL.md)).
- App Service `APPLICATIONINSIGHTS_CONNECTION_STRING`: turns on API telemetry.
- App Service `AllowedOrigins__0`: the Static Web Apps URL, so the browser may call the API.

**Database migrations are not deployed automatically.** Run `dotnet ef database update` yourself after a model change.

## Known gaps

- **No sign-in and no authentication.** The API has no login. Anyone who can reach the API URL can read, change, and delete every job. Sign-in with Entra ID is a planned stretch goal.
- **Scalar and OpenAPI are public in production.** `/scalar/v1` and `/openapi/v1.json` are enabled in every environment. Restrict them to Development before real data goes in.
- **Database access through a broad firewall rule.** The Azure SQL server has `AllowAllWindowsAzureIps` (0.0.0.0), which lets any Azure-hosted client try to connect. Login still needs an Entra identity with database access. There is also a rule for a developer machine that should be removed when it's no longer needed. Use a private endpoint or VNet rules for real data.
- **Alerts are not set up.** The planned rule (5xx errors on the API) is not created yet. Application Insights collects the data, but nothing notifies anyone.
- **The UI pipeline does not run the UI tests.** The Static Web Apps workflow builds and deploys but does not run `npm test`. The API workflow does run its tests.
- **Migrations are manual.** Run `dotnet ef database update` from `api/` after a model change. They do not run at startup or in the pipeline.
- **The serverless database auto-pauses.** The first request after an idle period can take a minute or more. The connection string has no `Connect Timeout` set, and `/health` returns 503 while the database resumes.
- **Some resources are outside `rg-tracker-dev`.** The SQL server, App Service, managed identity, and Static Web App are in another resource group, and some lack the required tags. CLAUDE.md requires `rg-tracker-dev` and both tags.
- **The browser's Application Insights connection string is committed.** This is deliberate (see CLAUDE.md). It is public in the JavaScript bundle and cannot read data. Do not commit the API's connection string.
- **Old action versions.** The Static Web Apps workflow uses `actions/checkout@v3` and `actions/github-script@v6`, and the API workflow uses `@v4` actions. GitHub warns about Node 20 deprecation.
- **No pagination.** `GET /api/jobs` returns every job. This is fine for a personal tracker, not for large data sets.
