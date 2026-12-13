# Development notes

Start with [local setup](../README.md#run-locally) using Node 26 LTS. Create a feature branch and open a pull request against main. Explain the player impact and how you verified it. Include screenshots for visual changes and credit any new media.

Run the [verification commands](../README.md#verification) before submitting. Keep scoring deterministic and add replay coverage for simulation changes. For Azure SQL, append a versioned Flyway migration and update the local PGlite schema when needed. Use disposable local databases for tests.

Keep production credentials, player data and local recordings out of commits. Follow [SECURITY.md](../SECURITY.md) for confidential reports.
