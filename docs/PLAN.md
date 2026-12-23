# Job Tracker on Azure: 2-day plan

Stack: ASP.NET Core Web API (`api/`), Angular (`web/`), GitHub, Azure.
Resource group: `rg-tracker-dev` (delete it to remove everything).

## Day 1: Backend on Azure
- [x] 1. Scaffold repo, `api/` and `web/`. Commit.
- [x] 2. Create Azure SQL logical server + serverless database (apply the free offer if shown).
- [x] 3. API locally: `Job` model (Company, Role, Status, AppliedOn, Notes), EF Core + SQLite, CRUD endpoints, test in Swagger/Scalar.
- [x] 4. Switch to Azure SQL: SQL Server provider, run migrations, connection string in App Service settings. Managed identity worked, so no SQL-auth fallback was needed.
- [x] 5. Deploy API to App Service. CRUD works on the public URL.
- [ ] 6. Buffer, fix, check Cost analysis. (Cost analysis not checked yet.)

## Day 2: Frontend, CI/CD, monitoring
- [x] 1. Angular UI: list, add/edit form, delete; API URL in environment config; CORS.
- [x] 2. Static Web Apps linked to GitHub; point UI at deployed API; add SWA URL to API CORS.
- [x] 3. GitHub Actions workflow for the API on push to `main`.
- [ ] 4. Application Insights (done: API telemetry via the Azure Monitor OpenTelemetry distro, UI telemetry via the browser SDK, `/health` with a database check). **Open: one alert rule (5xx).**
- [x] 5. README (architecture, services, run locally, known gaps) + CLAUDE.md.
- [ ] 6. Check costs; keep or delete `rg-tracker-dev`.

## Stretch
Key Vault + managed identity everywhere, Bicep, OIDC from GitHub Actions, Entra ID sign-in, Blob Storage, AI feature.

## Cost rules
- One resource group, tags `project=tracker`, `env=dev`.
- Avoid AKS, App Gateway, Firewall, Front Door Premium, provisioned Cosmos DB, dedicated SQL tiers.
- Check Cost analysis every few days; delete the RG before the trial ends.
