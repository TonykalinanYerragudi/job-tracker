# Job Tracker

A small web app for tracking job applications. For each application you store the company, role, status (Applied, Interviewing, Offer, Rejected, Withdrawn), date applied and notes. You can list, filter by status, add, edit and delete applications.

**Live app:** https://proud-sky-0e81ca800.4.azurestaticapps.net

![Job Tracker jobs page: a table of job applications with company, role, a colored status badge and the date applied, a status filter, an "Add job" button, and Edit and Delete buttons on each row](docs/images/job-list.png)

> The first request after a quiet period can take up to a minute. The API scales to zero and the database pauses when idle, so both have to wake up. The UI shows a loading message while it waits.

It is a learning project: an ASP.NET Core API and an Angular app, packaged with Docker and deployed to Azure by GitHub Actions.

**Tech stack**

- **API:** ASP.NET Core 10 Web API, Entity Framework Core, xUnit tests
- **UI:** Angular 21 (standalone components, signals, reactive forms), Vitest tests
- **Database:** Azure SQL (SQL Server 2022 in a container locally)
- **Containers:** Docker (multi-stage builds), Docker Compose, nginx for the UI
- **Cloud:** Azure Container Apps, Container Registry, Static Web Apps, Azure SQL, Application Insights
- **CI/CD:** GitHub Actions with OIDC sign-in to Azure

## Architecture

```mermaid
flowchart LR
  user([Browser])
  gha[GitHub Actions]

  subgraph azure["Azure (resource group rg-learning)"]
    swa[Static Web Apps<br/>Angular UI]
    ca[Container Apps<br/>.NET API]
    acr[(Container Registry)]
    sql[(Azure SQL<br/>serverless)]
    ai[Application Insights]
  end

  user -- "loads the UI" --> swa
  user -- "JSON over HTTPS" --> ca
  ca -- "managed identity" --> sql

  gha -- "push image" --> acr
  acr -- "pull image" --> ca
  gha -- "deploy new image" --> ca
  gha -- "deploy UI" --> swa

  user -. "page views, errors" .-> ai
  ca -. "requests, SQL calls, logs" .-> ai
```

The browser loads the Angular app from Static Web Apps, then calls the API on Container Apps directly. The API only accepts browser calls from the UI's address (CORS). It reads and writes Azure SQL using its managed identity, so there is no database password. The browser and the API both send telemetry to Application Insights.

## How the hosting evolved

1. **Version 1:** the API ran on Azure App Service. GitHub Actions built the .NET code and deployed it as a zip package.
2. **Version 2 (now):** the same API runs as a Docker container on Azure Container Apps. GitHub Actions builds an image, pushes it to Azure Container Registry, and Container Apps runs it.

**Why I moved:** to learn containers, to run the same container (built from one Dockerfile) on my Mac and in Azure, and to get revisions and scale to zero.

**How I moved safely:** both versions ran side by side on the same database. I tested the new API first, then changed the UI's API URL. App Service stays as a backup, so switching back is a one-line change.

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
| Static Web Apps (Free) | Hosts the Angular UI. Sends every route to `index.html`, so refreshing a page works. |
| Container Apps (Consumption) | Runs the API container. Scales to zero when idle, so it costs nothing while unused. |
| Container Registry | Stores the API images, one tag per commit. |
| Azure SQL Database (serverless, free offer) | Stores the job applications. Pauses after 60 minutes without use. |
| Application Insights + Log Analytics | Collects requests, SQL calls, logs and errors from the API, and page views and failed calls from the browser. |
| Managed identities (Microsoft Entra ID) | Let GitHub Actions and the API sign in to Azure services without passwords. |
| App Service (F1) | Temporary backup host for the API (version 1). Will be removed. |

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
   | Database | no address | Only the API container can reach it |

4. Stop it:

   ```sh
   docker compose down        # stop and remove the containers, keep the data
   docker compose down -v     # also delete the database volume (start fresh)
   ```

On Apple silicon Macs, SQL Server runs through emulation (it has no ARM image), so it starts slowly.

### Tests

```sh
dotnet test JobTracker.slnx                              # API tests (xUnit, SQLite in memory)
cd web && npm test -- --watch=false                      # UI tests (Vitest)
cd web && npm run build -- --configuration production   # production build
```

## How deployment works

Every workflow runs on a push to `main`, and only when its files change.

| Workflow | Starts when these change | What it does |
|---|---|---|
| `api-container.yml` | `api/**`, the workflow file. Or by hand. | Tests, builds the image, deploys it to Container Apps. |
| `azure-static-web-apps-*.yml` | `web/**`, the workflow file. Also on pull requests. | Builds the Angular app and deploys it. A pull request gets its own preview site. |
| `api.yml` | `api/**`, `tests/**`, the workflow file. Or by hand. | Tests and deploys the API to the App Service backup. |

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

**Database migrations in Azure are manual.** After a model change, run `dotnet ef database update` from `api/` against the Azure database.

## Security

**No stored passwords for Azure access.**

- **GitHub Actions to Azure:** GitHub Actions signs in with OIDC. GitHub gives each run a short-lived token, and Azure trusts it only for this repository's `main` branch. The token maps to a managed identity with three roles:
  - push images to the registry (AcrPush)
  - update Container Apps in `rg-learning` (Container Apps Contributor)
  - deploy the App Service backup (Website Contributor)
- **The API on Container Apps:** has its own managed identity. It uses it to pull its image from the registry (AcrPull) and to sign in to Azure SQL (Microsoft Entra authentication).
- **The App Service backup:** signs in to Azure SQL with its own system-assigned identity.

The registry's admin user is turned off. The only password is the local SQL Server password in your own `.env` file, which is git-ignored.

One exception: the UI deploy uses a Static Web Apps deployment token, stored as a GitHub secret.

## Known gaps

- **No user sign-in yet**, so use sample data only.

## What I learned

- **Docker images:** building small, non-root images with multi-stage builds, and keeping secrets out of them.
- **Docker Compose:** running a UI, an API and a database together, with health checks deciding the start order.
- **OIDC:** replacing stored deployment secrets with short-lived OIDC tokens and managed identities.
- **Least privilege:** giving each identity only the roles it needs.
- **Cold starts:** a serverless database and scale-to-zero hosting are cheap, but slow to wake, so the health check retries and the UI shows a loading message.
- **Health probes:** the container was running, but Azure never marked the new revision ready. The probes checked port 80, while the API listens on 8080. Changing all three probes to 8080 fixed it.

## Next steps

- **Kubernetes (AKS):** run the same containers on Kubernetes, to learn deployments, services and ingress.
- **Entra ID sign-in:** add user login to the UI, and require a valid token on the API.
- **Bicep:** describe all the Azure resources as code, so the whole setup can be recreated with one command.

## License

This project is under the MIT License. See [LICENSE](LICENSE).
