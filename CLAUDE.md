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
