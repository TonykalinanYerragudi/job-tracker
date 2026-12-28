# Job Application Tracker

## Stack
- Backend: ASP.NET Core Web API (`api/`)
- Frontend: Angular (`web/`)
- Database: Azure SQL
- Hosting: Azure Container Apps (API container, image in Azure Container Registry) and Azure Static Web Apps (web). App Service still runs the API as a temporary backup; the UI no longer calls it.
- Containers: Docker multi-stage builds (`api/Dockerfile`, `web/Dockerfile`) and Docker Compose for local development (`compose.yaml`).

## Azure rules
- All Azure resources go in the resource group `rg-learning` (that is where they all are today).
- Tag every Azure resource with `project=tracker` and `env=dev`.

## Secrets
- Never commit secrets or connection strings.
- Keep them out of source control: use `dotnet user-secrets` locally and app settings or Key Vault in Azure.
- Docker Compose reads the local SQL Server password from `.env` (git-ignored). Only `.env.example`, with placeholders, is committed.
- Azure access uses OIDC from GitHub and managed identities. Do not add passwords, client secrets or the ACR admin user.
- Exception: the Application Insights connection string used in the browser (`web/src/environments/environment.production.ts`) may be committed. It ends up in the public JavaScript bundle anyway, and it only says where telemetry is sent. It cannot read data. Do not commit the API's connection string or any key.
- Do not put real Azure server, database, App Service, Container App or registry names in committed docs. Use placeholders such as `<sql-server>`. Workflows may use real names.

## Structure
- `api/`: ASP.NET Core 10 API. `Controllers/JobsController.cs` (CRUD on `api/jobs`), `Data/AppDbContext.cs` (EF Core), `Dtos/JobDtos.cs` (request and response shapes), `Models/` (entity and enum), `Migrations/`, `Program.cs` (services, CORS, health, telemetry, Development-only migrations), `Dockerfile` and `.dockerignore`.
- `tests/JobTracker.Api.Tests/`: xUnit tests for the controller, using SQLite in memory.
- `web/`: Angular 21 app. `src/app/jobs/` (list and form pages), `src/app/services/` (`JobsService`, `api-errors.ts`, `telemetry.ts`), `src/app/models/job.ts`, `src/environments/` (API URL and telemetry string), `Dockerfile`, `.dockerignore`, `nginx.conf` (serves `index.html` for Angular routes), `public/staticwebapp.config.json` (Static Web Apps route fallback).
- `.github/workflows/`: `api-container.yml` (API tests, image build tagged with the commit SHA, push to ACR, Container Apps deploy, `/health` check), `azure-static-web-apps-*.yml` (UI deploy), `api.yml` (API build, test, deploy to the App Service backup), `show-oidc-claims.yml` (manual debugging).
- `compose.yaml`: local `db` (SQL Server 2022), `api` (port 5050) and `web` (port 4200). `.env.example`: placeholder for `SA_PASSWORD`.
- `docs/`: `PLAN.md` (the original plan and status), `AZURE-SQL.md` (managed identity setup for the App Service API).
- `JobTracker.slnx`: the solution for the API and its tests.

## Commands
- API run: `cd api && dotnet run --launch-profile http` (http://localhost:5297, Scalar at `/scalar/v1`).
- API tests: `dotnet test JobTracker.slnx` (from the repo root).
- Migrations: `cd api && dotnet ef migrations add <Name>`, then `dotnet ef database update`. Run `dotnet tool restore` first.
- UI run: `cd web && npm start` (http://localhost:4200).
- UI tests: `cd web && npm test -- --watch=false`.
- Production build: `cd web && npm run build -- --configuration production`.
- Docker Compose: `cp .env.example .env` and set `SA_PASSWORD`, then `docker compose up -d --build` (UI http://localhost:4200, API http://localhost:5050). Stop with `docker compose down`; add `-v` to delete the database volume.

## Conventions
- API: controllers return `JobResponse`, never the `Job` entity. Validation goes on `JobRequest` (a class, not a record; see the comment there).
- API: timestamps are UTC. Enums are stored and sent as text. `Notes` is never logged.
- API: logs use named placeholders (`logger.LogInformation("Created job {JobId} for {Company}", ...)`), so they can be queried in Application Insights.
- API: telemetry is on only when `APPLICATIONINSIGHTS_CONNECTION_STRING` is set. Tests and local runs send nothing.
- API: migrations run at startup only when the environment is Development and `Database:MigrateOnStartup` is true (Compose sets it). In Azure they are applied by hand with `dotnet ef database update`.
- UI: standalone components, signals, `inject()`, lazy routes with `loadComponent`, reactive forms. Service tests use `HttpTestingController`.
- UI: the API URL and telemetry string come from `environment.ts` (development, API on port 5297), `environment.docker.ts` (Docker Compose, port 5050, `--configuration docker`) and `environment.production.ts` (production, the Container Apps API).
- Git: commit only when asked. Commit messages end with the co-author line from the user's instructions.
