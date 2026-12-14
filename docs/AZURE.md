# Orbital Pursuit on Azure

The target is $0 in recurring hosting charges within the free allowances. No Azure account is needed to play locally or run tests. Only a manual GitHub Actions release can publish the game.

## What runs where

- One Free Static Web App serves `dist/web`, including models, audio and browser simulation. Direct links such as `/profile` fall back to the SPA. A first-time guest can start and play without requesting the API.
- The same origin routes `/api/*` to managed HTTP Functions. The Node 26 build targets the [supported Node 22 managed runtime](https://learn.microsoft.com/azure/static-web-apps/languages-runtimes). The handler forwards JSON, cookies and origin to Fastify without starting a listener. Passkeys, competition membership, replay verification and rankings remain server-side.
- The existing Azure SQL Database in the same subscription stores only game tables in the `orbital` schema. No SQL resources, firewall rules, standalone Functions plans, Blob archives, Key Vault or diagnostics workspaces are provisioned. Bicep creates a production resource group, the Free site and its server-side settings. Existing paid resources, if any, remain untouched and may continue billing.

## Cost and availability

Check the [Free site quotas](https://learn.microsoft.com/azure/static-web-apps/quotas) and [SQL free offer](https://learn.microsoft.com/azure/azure-sql/database/free-offer) before launch. Static hosting has a shared subscription bandwidth allowance. Exceeding it can take the whole site offline. SQL compute is shared with other workloads in that database. Production uses a dedicated free non-ledger database named `orbital` on the existing server. The workflow requires the free offer and AutoPause at the monthly limit. Do not use a ledger database because its history retains deleted records. Keep external query tools disconnected when idle. GitHub usage and optional domains have separate costs.

Health checks, unsigned session checks and guest flights do not query SQL. Leaderboards refresh on demand. Expired records are cleaned during successful writes, at most hourly per warm instance. Idle pool connections are released. Rate limits are per instance. SQL resume can outlast the first request. Retry a failed login or leaderboard request. Pending ranked replays remain local for retry from the profile or on reconnect while the ticket is valid. Guest campaigns continue if SQL is unavailable.

## One-time preparation before a future release

1. Identify the existing free database and confirm it can pause without disrupting other users. Reserve the `orbital` schema exclusively for this game. Check that the managed API can reach the SQL endpoint over TLS. A private-only endpoint needs a different connectivity plan. This project never opens the SQL firewall.
2. Run **Azure → database-info** and then **database-migrate** after setting up the protected environment below. Flyway Community owns `orbital.flyway_schema_history`. The migration identity needs permission to create the schema and its tables. The runner must have approved network access to SQL. Keep firewall rules scoped. If the hosted runner cannot reach SQL, use an authorized machine with Node 26 and Docker, set FLYWAY_URL to a TLS-verified SQL Server JDBC URL ending in `;authentication=ActiveDirectoryServicePrincipal`, FLYWAY_USER and FLYWAY_PASSWORD privately and run `npm run migrate`. Clear those variables afterward. Add changes under `infrastructure/database/migrations` as V2__description.sql and higher. Never edit applied migrations. Stop for manual reconciliation if a legacy schema already exists. Automatic baselining and cleaning are disabled.
3. Use separate Entra service principals for Flyway and the application. Create contained external database users using the application IDs as SQL SIDs. Grant the migrator CREATE TABLE and ownership of the orbital schema only. Keep Entra-only authentication enabled. With that user named `orbital_runtime`, grant only game data access in the target database.

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA::orbital TO [orbital_runtime];
DENY INSERT, UPDATE, DELETE ON OBJECT::orbital.flyway_schema_history TO [orbital_runtime];
```

4. Restrict both GitHub environments to the `main` branch. Set a required reviewer on `production-maintenance`, which is an approval-only gate with no deployment credentials. Keep the original `production` environment for Azure identity and settings, with no required reviewer. On an existing repository, configure and verify the maintenance reviewer and merge the workflow before removing the original reviewer. Federate a Microsoft Entra identity using GitHub OIDC subject `repo:OWNER@OWNER_ID/REPO@REPO_ID:environment:production`, issuer `https://token.actions.githubusercontent.com` and audience `api://AzureADTokenExchange`. It needs read access to the SQL server and database metadata, subscription deployment and resource group creation rights for provisioning, and access to manage the Static Web App, read its settings and fetch its publishing token. Restrict the bootstrap permissions after provisioning. The production identity has only site Contributor and database Reader. Run subscription-level provisioning with a separate authorized bootstrap identity. Keep allowConfigFileUpdates enabled so the published routing and API runtime settings are accepted. The SQL data credential is separate.
5. Set the GitHub environment values below. Never put credentials in Vite variables, the web root or source control.

| Name | Value |
| --- | --- |
| AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID | OIDC identity and target subscription |
| GAME_APP | Unique site name, 3–30 characters. Group name is `<GAME_APP>-production` |
| GAME_REGION | Optional supported Static Web Apps region, defaults to eastus2 |
| SQL_RESOURCE_GROUP, SQL_SERVER, SQL_DATABASE | Existing resource group, short logical server name and database name |
| SQL_USER | Runtime Entra application client ID |
| SQL_PASSWORD | **Environment secret** for the runtime Entra client secret |
| SQL_MIGRATION_USER, SQL_MIGRATION_PASSWORD | Flyway Entra client ID and separate client secret |

Choose a permanent hostname before passkey enrollment. Domain changes can require account recovery. Keep the deployment credential and SQL settings accessible only to trusted maintainers.

## Verification and release

Push and PR verification uses Node 26, local PGlite, a disposable SQL Server service, Playwright, offline Bicep compilation and a packaged Node 22 handler check. CI stages only `dist/web` and `dist/api`. The latter includes locked production dependencies. No pull request publishes a preview or uses production credentials.

Only production runs in Azure. Development and integration tests run locally or on disposable CI services. From main, manually run the Azure workflow in this order. Manual code-only releases proceed without a second approval after validation; all other operations still require the production maintenance review.

1. **preview** validates infrastructure. **provision** creates or updates the Free site and reports its generated hostname in the workflow summary.
2. Create a DNS-only Cloudflare CNAME named `orbital` in `ericslutz.dev` pointing to that hostname. Wait for DNS propagation, then run **bind-domain**. Verify HTTPS at `https://orbital.ericslutz.dev` before registering passkeys. This is the only production origin.
3. Run the database steps above and grant the separate runtime user its limited permissions.
4. **release** publishes the verified site and API only after checking the domain, Free SKU and SQL configuration. The workflow checks the homepage and API readiness without waking SQL. Verify passkeys, a private room and a ranked run separately.

For rollback, restore the known-good source on main, verify it against the current schema and run a code-only release. Keep schema changes backward compatible. Never delete the database to roll back the game.
