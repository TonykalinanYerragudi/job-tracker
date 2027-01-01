# Job Application Tracker

## Stack
- Backend: ASP.NET Core Web API (`api/`)
- Frontend: Angular (`web/`)
- Database: Azure SQL
- Hosting: Azure Container Apps (API container, image in Azure Container Registry) and Azure Static Web Apps (web). Sign-in: Microsoft Entra External ID (Google as an extra option). The App Service backup (version 1) is stopped, but `api.yml` still deploys to it.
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
- `api/`: ASP.NET Core 10 API. `Controllers/JobsController.cs` (CRUD on `api/jobs`, signed-in users only), `Auth/` (`EntraExternalIdOptions.cs` settings, policy and claim names; `UserProvisioner.cs` creates the `Users` row on first request), `Data/AppDbContext.cs` (EF Core), `Data/DatabaseConnection.cs` (which connection string to use), `Dtos/JobDtos.cs` (request and response shapes), `Models/` (`Job`, `User`, enum), `Migrations/`, `Program.cs` (services, JWT sign-in, policies, CORS, health, telemetry, Development-only migrations), `Dockerfile` and `.dockerignore`.
- `tests/JobTracker.Api.Tests/`: xUnit tests using SQLite in memory. `JobsControllerTests` (controller), `AuthorizationTests` (HTTP through `ApiFactory`, a `WebApplicationFactory` with `TestAuthHandler` in place of JWT), `UserProvisionerTests` (first-request user creation, including two at once), `DatabaseConnectionTests` (local by default, live only on request).
- `web/`: Angular 21 app. `src/app/auth/` (MSAL setup `msal.ts`, `AuthService`, `authGuard`/`signedOutGuard`, `authInterceptor`, `testing.ts` fake for specs), `src/app/welcome/` (shown when a signed-out visitor opens an edit page), `src/app/jobs/` (list and form pages, `sample-jobs.ts` guest data, `job-draft.service.ts` form values kept across sign-in), `src/app/shared/sign-in-prompt.ts` (sign-in dialog), `src/app/services/` (`JobsService`, `api-errors.ts`, `telemetry.ts`), `src/app/models/job.ts`, `src/environments/` (API URL, telemetry string, and `auth-settings.ts` shared sign-in identifiers), `Dockerfile`, `.dockerignore`, `nginx.conf` (serves `index.html` for Angular routes), `public/staticwebapp.config.json` (Static Web Apps route fallback).
- `.github/workflows/`: `api-container.yml` (API tests, image build tagged with the commit SHA, push to ACR, Container Apps deploy, `/health` check), `azure-static-web-apps-*.yml` (UI deploy), `api.yml` (API build, test, deploy to the stopped App Service backup), `show-oidc-claims.yml` (manual debugging).
- `compose.yaml`: local `db` (SQL Server 2022, port 1433 on 127.0.0.1 only), `api` (port 5050) and `web` (port 4200). `.env.example`: placeholder for `SA_PASSWORD`.
- `docs/`: `PLAN.md` (the original plan and status), `AZURE-SQL.md` (managed identity setup for the App Service API), `images/` (README screenshot: the signed-out view, sample data only).
- `JobTracker.slnx`: the solution for the API and its tests.

## Commands
- API run: `cd api && dotnet run --launch-profile http` (http://localhost:5297, Scalar at `/scalar/v1`). Uses the local SQL Server container (`ConnectionStrings:Local` in user-secrets).
- API tests: `dotnet test JobTracker.slnx` (from the repo root).
- Migrations: `cd api && dotnet ef migrations add <Name>`, then `dotnet ef database update` (updates the local SQL Server container; start it with `docker compose up -d db`). Run `dotnet tool restore` first. The live database only with `dotnet ef database update -- --Database:UseLive=true`, and only when the user asks.
- UI run: `cd web && npm start` (http://localhost:4200).
- UI tests: `cd web && npm test -- --watch=false`.
- Production build: `cd web && npm run build -- --configuration production`.
- Docker Compose: `cp .env.example .env` and set `SA_PASSWORD`, then `docker compose up -d --build` (UI http://localhost:4200, API http://localhost:5050). Stop with `docker compose down`; add `-v` to delete the database volume.

## Conventions
- API: controllers return `JobResponse`, never the `Job` entity. Validation goes on `JobRequest` (a class, not a record; see the comment there).
- API: timestamps are UTC. Enums are stored and sent as text. `Notes` is never logged.
- API: logs use named placeholders (`logger.LogInformation("Created job {JobId} for {Company}", ...)`), so they can be queried in Application Insights.
- API: sign-in uses Microsoft Entra External ID access tokens (JWT bearer). Settings are in the `EntraExternalId` section (`Authority`, `Audience`, `RequiredScope`); they are identifiers, not secrets. `/api/jobs` needs the `JobsReadWrite` policy (token with the `Jobs.ReadWrite` scope and an `oid`). Everything else needs a signed-in user unless marked `AllowAnonymous()` (health, OpenAPI, Scalar).
- API: every job query starts from the current user's jobs (`MyJobs(userId)`). Another user's job returns 404. The owner always comes from the token, never from the request.
- API: telemetry is on only when `APPLICATIONINSIGHTS_CONNECTION_STRING` is set. Tests and local runs send nothing.
- API: connection string choice is in `Data/DatabaseConnection.cs`. Outside Development: `ConnectionStrings:Default`. In Development: `ConnectionStrings:Local` (the Compose SQL Server), or `Default` (live) only with `Database:UseLive=true`; a missing `Local` fails instead of falling back. Never log the connection string.
- API: migrations run at startup only when the environment is Development, `Database:MigrateOnStartup` is true (Compose sets it) and the database is not live. In Azure they are applied by hand with `dotnet ef database update -- --Database:UseLive=true`. Merging deploys the API at once, so each schema change must work with both the old and the new API: add a required column as optional first, deploy, fill in or remove old rows, then make it required.
- UI: standalone components, signals, `inject()`, lazy routes with `loadComponent`, reactive forms. Service tests use `HttpTestingController`.
- UI: sign-in uses MSAL Angular v5 (the line that supports Angular 19-21; v6 needs Angular 22) with `@azure/msal-browser` v5: redirect flow, PKCE, no client secret, sessionStorage, redirect URI = the site's origin. Only `AuthService` talks to MSAL. The authority must include the tenant ID (`https://<tenant>.ciamlogin.com/<tenant-id>/`): MSAL v5 checks the metadata issuer, and without it sign-in fails with `endpoints_resolution_error`. Only `jobs/:id/edit` is guarded (`authGuard`); the list and Add job are open to visitors. `authInterceptor` adds the token only when `isApiRequest()` matches `apiBaseUrl` + `/api/`. Never send tokens, names or emails to Application Insights (`scrubTelemetry` in `telemetry.ts`).
- UI: signed out, the list shows `SAMPLE_JOBS` (never sent to or loaded from the API) with a "Sample data" label. Saving, editing or deleting asks the visitor to sign in. Unsaved form values wait in sessionStorage (`JobDraftService`) and are cleared after a save, Cancel or sign-out. Signed in, only the user's real jobs are shown.
- UI: the API URL and telemetry string come from `environment.ts` (development, API on port 5297), `environment.docker.ts` (Docker Compose, port 5050, `--configuration docker`) and `environment.production.ts` (production, the Container Apps API).
- Git: commit only when asked. Commit messages end with the co-author line from the user's instructions.
