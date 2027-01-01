# Job Tracker

A small web app for tracking job applications. For each application you store the company, role, status (Applied, Interviewing, Offer, Rejected, Withdrawn), date applied and notes.

- **Look around first.** Without signing in you see a few made-up jobs, clearly marked "Sample data". You can open the Add job form and type. When you press Save, the app asks you to sign in and keeps what you typed.
- **Sign in** with Google or an email code (a one-time passcode sent to your email), through Microsoft Entra External ID.
- **Only your own jobs.** After sign-in you see, add, edit, filter and delete your own applications. Nobody else can see them.

**Live app:** https://proud-sky-0e81ca800.4.azurestaticapps.net

![Job Tracker before sign-in: the jobs page with a "Sample data" label, a banner saying "Sign in to track your own jobs", a Sign in button in the header, and a table of four made-up jobs with status badges and Edit and Delete buttons](docs/images/job-list.png)

> The first request after a quiet period can take up to a minute. The API scales to zero and the database pauses when idle, so both have to wake up. The UI shows a loading message while it waits.

It is a learning project: an ASP.NET Core API and an Angular app, packaged with Docker and deployed to Azure by GitHub Actions.

**Tech stack**

- **API:** ASP.NET Core 10 Web API, Entity Framework Core, JWT bearer authentication, xUnit tests
- **UI:** Angular 21 (standalone components, signals, reactive forms), MSAL Angular for sign-in, Vitest tests
- **Sign-in:** Microsoft Entra External ID, with Google as an extra sign-in option
- **Database:** Azure SQL (SQL Server 2022 in a container locally)
- **Containers:** Docker (multi-stage builds), Docker Compose, nginx for the UI
- **Cloud:** Azure Container Apps, Container Registry, Static Web Apps, Azure SQL, Application Insights
- **CI/CD:** GitHub Actions with OIDC sign-in to Azure

## Architecture

```mermaid
flowchart TB
  user([Browser])
  gha[GitHub Actions]
  google[Google]

  entra[Microsoft Entra External ID<br/>sign-in]

  subgraph azure["Azure (resource group rg-learning)"]
    swa[Static Web Apps<br/>Angular UI]
    ca[Container Apps<br/>.NET API]
    acr[(Container Registry)]
    sql[(Azure SQL<br/>serverless)]
    ai[Application Insights]
  end

  user -- "loads the UI" --> swa
  user -- "signs in, gets tokens" --> entra
  entra -- "Sign in with Google" --> google
  user -- "JSON + access token" --> ca
  ca -- "signing keys" --> entra
  ca -- "managed identity" --> sql

  gha -- "push image" --> acr
  acr -- "pull image" --> ca
  gha -- "deploy new image" --> ca
  gha -- "deploy UI" --> swa

  user -. "page views, errors" .-> ai
  ca -. "requests, SQL calls, logs" .-> ai
```

The browser loads the Angular app from Static Web Apps. To sign in, it goes to Microsoft Entra External ID, which can hand off to Google. The browser then calls the API on Container Apps directly, with an access token. The API only accepts browser calls from the UI's address (CORS). It reads and writes Azure SQL with its managed identity, so there is no database password. The browser and the API both send telemetry to Application Insights.

## How sign-in works

1. **Sign in.** The UI uses MSAL (Microsoft Authentication Library). It sends the browser to the Entra External ID sign-in page, where you choose Google or an email code. MSAL uses the authorization code flow with PKCE. PKCE means the browser app needs no client secret.
2. **Tokens.** Entra sends the browser back to the site with a one-time code. MSAL swaps it for tokens and keeps them in `sessionStorage`, so they last only as long as the browser tab.
3. **Calls to the API.** Before each call to the API, MSAL gives the UI an access token (renewing it quietly when needed). The UI sends it as `Authorization: Bearer <token>`, and only to the API. If the token can't be renewed, the UI asks you to sign in again.
4. **The API checks the token:** the signature (with the tenant's public keys), the issuer, the audience (the API's client ID), the expiry, and the `Jobs.ReadWrite` scope.
5. **First request.** On your first request the API creates your row in `Users`. It uses the token's `oid` claim (your permanent ID in the tenant), plus your name and email if the token has them. A unique index makes two first requests at the same moment safe.
6. **Only your jobs.** Every read, update and delete is filtered by your `UserId`. The owner of a new job always comes from the token, never from the request.

## Data model

```mermaid
erDiagram
  Users ||--o{ Jobs : "owns"
  Users {
    int Id PK
    string ExternalId UK "token oid claim"
    string Email "optional"
    string DisplayName "optional"
    datetime CreatedAt "UTC"
  }
  Jobs {
    int Id PK
    int UserId FK
    string Company
    string Role
    string Status "stored as text"
    date AppliedOn
    string Notes "optional"
    datetime CreatedAt "UTC"
    datetime UpdatedAt "UTC"
  }
```

Each job belongs to one user through `Jobs.UserId`, which has an index. Deleting a user deletes their jobs.

## Security

- **No token, no data.** Every `/api/jobs` endpoint returns **401** without a valid token, and **403** without the `Jobs.ReadWrite` scope. `/health` stays open for the health checks. Tests: `No_token_returns_401` and `Token_without_the_scope_returns_403` in `tests/JobTracker.Api.Tests/AuthorizationTests.cs`.
- **Other people's jobs look missing.** Reading, editing or deleting another user's job returns **404**, so you can't even tell it exists. Tests: `User_B_cannot_list_read_edit_or_delete_user_As_job`, `Each_user_lists_only_their_own_jobs` and `A_userId_in_the_request_body_is_ignored`.
- **No passwords at all for users.** You sign in with Google or an email code, and Entra External ID checks who you are. The app stores no passwords: the `Users` table has no password column.
- **No passwords for Azure access:**
  - **The API to Azure SQL:** the API signs in with its managed identity (`Authentication=Active Directory Managed Identity`). Its connection string has no password.
  - **GitHub Actions to Azure:** signs in with OIDC. GitHub gives each run a short-lived token. The managed identity it maps to has one federated credential, which trusts only this repository's `main` branch. That identity has three roles, each on as little as possible:
    - **AcrPush** on the registry: push images.
    - **Container Apps Contributor** on `rg-learning`: update the Container App.
    - **Website Contributor** on the App Service app only: deploy the stopped backup.
  - **The API's image:** the Container App pulls it with its own user-assigned managed identity, which has only **AcrPull** on the registry. No registry password is used, and the registry's admin user is turned off.
- **No personal data in telemetry.** The UI never sends tokens, names or emails to Application Insights, and it removes sign-in values from URLs before sending.

Two exceptions use stored secrets: the UI deploy uses a Static Web Apps deployment token (a GitHub secret), and local Docker Compose uses a SQL Server password in your own git-ignored `.env` file.

## Run it locally with Docker Compose

You need Docker Desktop. `compose.yaml` starts three containers: SQL Server, the API and the UI.

1. Create your `.env` file and set a password. `.env` is git-ignored.

   ```sh
   cp .env.example .env
   # edit .env and set SA_PASSWORD
   ```

   The password needs at least 8 characters, with at least 3 of these: uppercase, lowercase, digits, symbols. Avoid `; = " ' $`.

2. Build and start everything:

   ```sh
   docker compose up -d --build
   docker compose logs -f api     # optional: watch the API start
   ```

   On the first start the API creates the database tables from the EF Core migrations. This only happens in this local setup.

3. Open the app:

   | Container | Address | Notes |
   |---|---|---|
   | UI | http://localhost:4200 | Angular app served by nginx |
   | API | http://localhost:5050 | Try `/health`, `/health/live` and `/scalar/v1` |
   | Database | `127.0.0.1,1433` | Only from your Mac (used by `dotnet run`, see below) |

4. Stop it:

   ```sh
   docker compose down        # stop and remove the containers, keep the data
   docker compose down -v     # also delete the database volume (start fresh)
   ```

**Signing in locally works.** The local app uses the real Entra External ID tenant. `http://localhost:4200` is registered as a redirect URI of the UI's app registration (platform "Single-page application"), so sign-in comes back to the local UI. You need an internet connection, because the sign-in page and the token checks are online. If you have no account yet, choose "Create one" on the sign-in page.

Your local jobs go into the SQL Server container, not Azure. The API's sign-in settings are in `compose.yaml` and `api/appsettings.json`.

On Apple silicon Macs, SQL Server runs through emulation (it has no ARM image), so it starts slowly.

### Run the API with `dotnet run`

`dotnet run` and `dotnet ef` also use the SQL Server container by default. In Development the API reads `ConnectionStrings:Local`, never the live database's `ConnectionStrings:Default`, unless you ask for it (see below). If `ConnectionStrings:Local` is missing, the API stops at startup instead of falling back to the live database. The rules are in `api/Data/DatabaseConnection.cs`.

1. Start only the database (with `.env` set up as above):

   ```sh
   docker compose up -d db
   ```

2. Once, save the local connection string in user-secrets. Use the same password as `SA_PASSWORD` in `.env`:

   ```sh
   cd api
   dotnet user-secrets set ConnectionStrings:Local "Server=127.0.0.1,1433;Database=JobTracker;User Id=sa;Password=<SA_PASSWORD>;Encrypt=True;TrustServerCertificate=True;"
   ```

3. Create the tables, then run the API:

   ```sh
   dotnet tool restore
   dotnet ef database update          # the SQL Server container
   dotnet run --launch-profile http   # http://localhost:5297
   ```

At startup the API logs which connection string it uses (the name, never the value).

**Using the live database on purpose.** Add `--Database:UseLive=true` after `--`. Then `ConnectionStrings:Default` is used, and the startup log says `LIVE database`:

```sh
dotnet run --launch-profile http -- --Database:UseLive=true
dotnet ef database update -- --Database:UseLive=true
```

`Database:MigrateOnStartup` never runs against the live database.

### Tests

```sh
dotnet test JobTracker.slnx                              # API tests (xUnit, SQLite in memory)
cd web && npm test -- --watch=false                      # UI tests (Vitest)
cd web && npm run build -- --configuration production   # production build
```

The API tests use a test sign-in handler instead of real tokens.

## How deployment works

Every workflow runs on a push to `main`, and only when its files change.

| Workflow | Starts when these change | What it does |
|---|---|---|
| `api-container.yml` | `api/**`, the workflow file. Or by hand. | Tests, builds the image, deploys it to Container Apps. |
| `azure-static-web-apps-*.yml` | `web/**`, the workflow file. Also on pull requests. | Builds the Angular app and deploys it. A pull request gets its own preview site. |
| `api.yml` | `api/**`, `tests/**`, the workflow file. Or by hand. | Tests and deploys the API to the App Service backup, which is stopped (see Hosting). |

The API container workflow, step by step:

1. **Tests first.** Runs the API tests. If they fail, nothing is deployed.
2. **Sign in.** Signs in to Azure with OIDC (see Security).
3. **Build and push.** Builds the image for `linux/amd64` and tags it with the commit SHA. Then pushes it to the Container Registry.
4. **Deploy.** Updates the Container App to the new image. Only the image changes. Settings, scaling and identity stay the same.
5. **Check.** Waits for the new version to be ready, then calls `/health` every 10 seconds for up to 3 minutes. `/health` also checks the database, which may need time to wake up. The run fails unless the answer is `Healthy`.

**Rolling back.** Every image is kept in the registry under its commit SHA. To go back, point the Container App at an older tag:

```sh
az containerapp update -g rg-learning -n <container-app> \
  --image <registry>.azurecr.io/jobtracker-api:<older-commit-sha>
```

Or revert the bad commit on `main`. The workflow then builds and deploys the reverted code.

**Database migrations in Azure are manual.** No workflow runs them. After a model change, run `dotnet ef database update -- --Database:UseLive=true` from `api/` (without the flag it updates the local container). Merging deploys the API at once, so plan each change so that the API running at every moment works with the database at that moment (see What I learned).

## Hosting

1. **Version 1:** the API ran on Azure App Service. GitHub Actions built the .NET code and deployed it as a zip package.
2. **Version 2 (now):** the same API runs as a Docker container on Azure Container Apps. GitHub Actions builds an image, pushes it to Azure Container Registry, and Container Apps runs it.

**Why I moved:** to learn containers, to run the same container (built from one Dockerfile) on my Mac and in Azure, and to get revisions and scale to zero.

**How I moved safely:** both versions ran side by side on the same database. I tested the new API first, then changed the UI's API URL.

**Today:** the App Service app is **stopped** (on the free F1 plan), and the UI doesn't call it. `api.yml` still exists and still deploys to it.

| | App Service (version 1) | Container Apps (version 2) |
|---|---|---|
| What gets deployed | The published .NET app, as a zip package | A Docker image from Container Registry, tagged with the commit SHA |
| How it scales here | Free plan (F1): one instance, never scales to zero. The free plan unloads the app when idle, so the first request is slow too. Paid plans scale out and can stay always on. | On HTTP traffic, from 0 to 1 copy. Scales to zero when idle, then wakes on the next request. |
| How to roll back | Re-run the workflow for an older commit, or revert on `main`. Paid plans add deployment slots for an instant swap back. | Point the app at an older image tag. Each change creates a new revision. |
| When I'd choose it | One web app or API, deployed as code with no Dockerfile. It has built-in extras such as deployment slots, sign-in and custom domains. | The app is already a container, I want the same image everywhere, scale to zero, or several services together. |

## Azure services

All resources are in the resource group `rg-learning`.

| Service | What it does here |
|---|---|
| Static Web Apps (Free) | Hosts the Angular UI. Sends every route to `index.html`, so refreshing a page and coming back from sign-in work. |
| Container Apps (Consumption) | Runs the API container. Scales to zero when idle, so it costs nothing while unused. |
| Container Registry | Stores the API images, one tag per commit. |
| Azure SQL Database (serverless, free offer) | Stores users and their job applications. Pauses after 60 minutes without use. |
| Application Insights + Log Analytics | Collects requests, SQL calls, logs and errors from the API, and page views and failed calls from the browser. |
| Microsoft Entra External ID | Signs users in (Google or an email code). It is a separate tenant, linked to `rg-learning`. The UI and the API each have an app registration in it. |
| Managed identities (Microsoft Entra ID) | Let GitHub Actions and the API sign in to Azure services without passwords. |
| App Service (F1) | Version 1 host for the API. Stopped. |

## Known gaps

- **OpenAPI and Scalar are public** in every environment (`/openapi/v1.json`, `/scalar/v1`). They describe the API but return no data without a token.
- **Azure SQL still accepts SQL logins.** The API uses its managed identity, but "Microsoft Entra-only authentication" is not turned on for the server.
- **Migrations are run by hand** from a developer machine.
- **`api.yml` still deploys** to the stopped App Service.

## What I learned

- **Docker images:** building small, non-root images with multi-stage builds, and keeping secrets out of them.
- **Docker Compose:** running a UI, an API and a database together, with health checks deciding the start order.
- **OIDC:** replacing stored deployment secrets with short-lived OIDC tokens and managed identities.
- **Least privilege:** giving each identity only the roles it needs.
- **Cold starts:** a serverless database and scale-to-zero hosting are cheap, but slow to wake, so the health check retries and the UI shows a loading message.
- **Health probes:** the container was running, but Azure never marked the new revision ready. The probes checked port 80, while the API listens on 8080. Changing all three probes to 8080 fixed it.
- **MSAL's `endpoints_resolution_error`:** sign-in failed before the browser even left the site, with only "Sign-in failed". MSAL v5 checks the `issuer` in the tenant's metadata against the configured authority. The metadata says `https://<tenant-id>.ciamlogin.com/<tenant-id>/v2.0`, but the authority was `https://<tenant>.ciamlogin.com/` with no tenant ID, so the check failed (`issuer_validation_failed`, which MSAL reports as `endpoints_resolution_error`). Adding the tenant ID, `https://<tenant>.ciamlogin.com/<tenant-id>/`, fixed it. See [MSAL issue #8592](https://github.com/AzureAD/microsoft-authentication-library-for-js/issues/8592). Logging MSAL's error codes in development builds is what showed the real cause.
- **Adding a required column without downtime:** I added the required `Jobs.UserId` in one step. That left no safe order: the new API needs the new column, and the old API can't save jobs once the column is required. Merging deployed the new API first, so signed-in calls to `/api/jobs` returned 500 until I ran the migration (`/health` still passed). The migration also had to delete the old jobs, because they had no owner. **What I would do next time:** add `UserId` as optional, deploy the new API, fill in or remove the old rows, and only then make `UserId` required.

## Next steps

- **Kubernetes (AKS):** run the same containers on Kubernetes, to learn deployments, services and ingress.
- **Bicep:** describe all the Azure resources as code, so the whole setup can be recreated with one command.
- **Clean up version 1:** remove the App Service app and `api.yml`.

## License

This project is under the MIT License. See [LICENSE](LICENSE).
