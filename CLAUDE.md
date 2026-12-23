# Job Application Tracker

## Stack
- Backend: ASP.NET Core Web API (`api/`)
- Frontend: Angular (`web/`)
- Database: Azure SQL
- Hosting: Azure App Service (API) and Azure Static Web Apps (web)

## Azure rules
- All Azure resources go in the resource group `rg-tracker-dev`.
- Tag every Azure resource with `project=tracker` and `env=dev`.

## Secrets
- Never commit secrets or connection strings.
- Keep them out of source control: use `dotnet user-secrets` locally and app settings or Key Vault in Azure.
- Exception: the Application Insights connection string used in the browser (`web/src/environments/environment.production.ts`) may be committed. It ends up in the public JavaScript bundle anyway, and it only says where telemetry is sent. It cannot read data. Do not commit the API's connection string or any key.
- Do not put real Azure server, database, or App Service names in committed docs. Use placeholders such as `<sql-server>`.

## Structure
- `api/`: ASP.NET Core 10 API. `Controllers/JobsController.cs` (CRUD on `api/jobs`), `Data/AppDbContext.cs` (EF Core), `Dtos/JobDtos.cs` (request and response shapes), `Models/` (entity and enum), `Migrations/`, `Program.cs` (services, CORS, health, telemetry).
- `tests/JobTracker.Api.Tests/`: xUnit tests for the controller, using SQLite in memory.
- `web/`: Angular 21 app. `src/app/jobs/` (list and form pages), `src/app/services/` (`JobsService`, `api-errors.ts`, `telemetry.ts`), `src/app/models/job.ts`, `src/environments/` (API URL and telemetry string).
- `.github/workflows/`: `api.yml` (API build, test, deploy), `azure-static-web-apps-*.yml` (UI deploy), `show-oidc-claims.yml` (manual debugging).
- `docs/`: `PLAN.md` (the plan and status), `AZURE-SQL.md` (managed identity setup).
- `JobTracker.slnx`: the solution for the API and its tests.

## Commands
- API run: `cd api && dotnet run --launch-profile http` (http://localhost:5297, Scalar at `/scalar/v1`).
- API tests: `dotnet test JobTracker.slnx` (from the repo root).
- Migrations: `cd api && dotnet ef migrations add <Name>`, then `dotnet ef database update`. Run `dotnet tool restore` first.
- UI run: `cd web && npm start` (http://localhost:4200).
- UI tests: `cd web && npm test -- --watch=false`.
- Production build: `cd web && npm run build -- --configuration production`.

## Conventions
- API: controllers return `JobResponse`, never the `Job` entity. Validation goes on `JobRequest` (a class, not a record; see the comment there).
- API: timestamps are UTC. Enums are stored and sent as text. `Notes` is never logged.
- API: logs use named placeholders (`logger.LogInformation("Created job {JobId} for {Company}", ...)`), so they can be queried in Application Insights.
- API: telemetry is on only when `APPLICATIONINSIGHTS_CONNECTION_STRING` is set. Tests and local runs send nothing.
- UI: standalone components, signals, `inject()`, lazy routes with `loadComponent`, reactive forms. Service tests use `HttpTestingController`.
- UI: the API URL and telemetry string come from `environment.ts` (development) and `environment.production.ts` (production).
- Git: commit only when asked. Commit messages end with the co-author line from the user's instructions.
