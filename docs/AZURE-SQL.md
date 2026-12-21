# Azure SQL access for the API (Step 5: App Service)

This guide connects the deployed API to Azure SQL with **managed identity**, so the app needs no password.

Placeholders used below. Replace them with your own values. Find them in the Azure portal, or with `az sql server list -o table` and `az sql db list -g <sql-resource-group> -s <sql-server> -o table`. Keep the real values out of git.

Values used below:

| Item | Value |
|---|---|
| SQL server | `<sql-server>.database.windows.net` |
| Database | `<database>` |
| App Service name | `<app-name>` (replace everywhere) |
| Resource group for the App Service | `rg-tracker-dev` |

## Background (short)

- **Managed identity** is an identity Azure gives to your App Service, like a service account. Azure manages its credentials, so there is no password to store.
- **Entra ID** (formerly Azure AD) is Microsoft's identity service. Azure SQL can trust Entra identities, so you can give the App Service identity permission to use the database.
- The connection string uses `Authentication=Active Directory Default`. On your machine that picks up your `az login`. On App Service it picks up the managed identity. The same string works in both places.

## 1. Turn on the system-assigned managed identity

```sh
az webapp identity assign \
  --resource-group rg-tracker-dev \
  --name <app-name>
```

The output includes a `principalId`. Save it if you want to inspect the identity later.

## 2. Create a database user for the identity (run as the Entra admin)

Run these as the Entra admin of the server (your account). Connect to the **database** `<database>`, not `master`. You can use the Azure portal's Query editor on the database, SSMS, or Azure Data Studio.

```sql
-- Creates a database user that is linked to the App Service identity.
-- The name must match the App Service name exactly.
CREATE USER [<app-name>] FROM EXTERNAL PROVIDER;

-- Read, write, and schema-change rights.
-- db_ddladmin lets EF Core migrations run. You can remove it later
-- if you move migrations out of the app's runtime.
ALTER ROLE db_datareader ADD MEMBER [<app-name>];
ALTER ROLE db_datawriter ADD MEMBER [<app-name>];
ALTER ROLE db_ddladmin   ADD MEMBER [<app-name>];
```

Check the result:

```sql
SELECT name, type_desc FROM sys.database_principals WHERE name = N'<app-name>';

SELECT r.name AS role_name
FROM sys.database_role_members rm
JOIN sys.database_principals r ON rm.role_principal_id = r.principal_id
JOIN sys.database_principals m ON rm.member_principal_id = m.principal_id
WHERE m.name = N'<app-name>';
```

Expected: one `EXTERNAL` user, and three roles: `db_datareader`, `db_datawriter`, `db_ddladmin`.

## 3. Set the connection string in App Service

Store it as an app setting. The double underscore `__` means a nested key, so `ConnectionStrings__Default` is read as `ConnectionStrings:Default`. The string has no password, so it is safe in App Service settings.

```sh
az webapp config appsettings set \
  --resource-group rg-tracker-dev \
  --name <app-name> \
  --settings "ConnectionStrings__Default=Server=tcp:<sql-server>.database.windows.net,1433;Database=<database>;Authentication=Active Directory Default;Encrypt=True;TrustServerCertificate=False;"
```

The same value can be set in the portal under **App Service > Settings > Environment variables > App settings**.

Do not use `dotnet user-secrets` on App Service. User-secrets only work on your machine.

## 4. Allow the App Service to reach the server

The server currently has the rule `AllowAllWindowsAzureIps` (0.0.0.0), which lets any Azure service connect. That is broad, and it is listed as a known gap in the README. For a stricter setup, use a private endpoint or a Virtual Network rule, which is out of scope for this step.

## 5. Restart and test

```sh
az webapp restart --resource-group rg-tracker-dev --name <app-name>
curl https://<app-name>.azurewebsites.net/api/jobs
```

An empty list `[]` means the API connected to the database. A 500 error usually means the user from step 2 is missing or the connection string is wrong. Check **App Service > Log stream** or **Application Insights** for the exception.

## Notes

- Migrations are applied from your machine with `dotnet ef database update`, not at app startup. The App Service only needs data access.
- The database is on the **serverless free offer** and auto-pauses. The first request after a pause can take about a minute. This is normal.
