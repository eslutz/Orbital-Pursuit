# Orbital Pursuit API

Use a single HTTPS origin for the built app and the API. The production host name is the passkey relying party ID. Existing passkeys are bound to that domain. Set up the permanent app domain before inviting players.

## Running locally

- For Vite development run `npm run api` and `npm run dev` separately. Visit `http://localhost:5173`. Vite proxies the browser's API requests to port 3000.
- To serve a production build locally, run `npm run build`, then `npm start`. Visit `http://localhost:3000`.
- Set `ORIGIN` to override the expected browser origin including scheme and non-default port. Access via a LAN IP over plain HTTP will not support WebAuthn. Use an HTTPS development domain for cross-device passkey testing.
- When `SQL_CONNECTION_STRING` is absent, `npm start` saves game data in `.orbital.local/` and `npm run api` uses disposable PGlite in memory. Avoid running two standalone processes against the same data directory. The device may retain a passkey after a disposable test account is gone.
- For SQL Server development use a dedicated local test database. Managed Functions receive SQL_HOST, SQL_DATABASE, SQL_USER, SQL_PASSWORD and an HTTPS ORIGIN through Static Web App settings.

Use Flyway Community via `npm run migrate` with FLYWAY_URL, FLYWAY_USER and FLYWAY_PASSWORD before the first Azure release. Local PGlite applies its own migrations on startup. See [Azure setup](AZURE.md).

## API contract

The shared typed browser wrapper is in [client.ts](../apps/api/client.ts). All API calls are under `/api`. Send JSON for POSTs with the exact configured Origin. Session cookies are HTTP-only. Failures return a JSON message with the HTTP status.

| Route                                         | Purpose                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| GET health                                    | Check API readiness without waking SQL                                                            |
| GET me                                        | Read profile, rooms, passkeys, ranking, preferences and most recent 100 runs. Guests receive null |
| POST auth/start, auth/finish                  | Complete a registration, discoverable-credential login, passkey addition or recovery              |
| POST preferences, passkeys/remove, reset-code | Save preferences, remove a secondary credential or replace a recovery code                        |
| POST logout, delete                           | End a session or delete the account and associated records                                        |
| POST rooms/create, rooms/join, rooms/manage   | Create a room, redeem a code or manage membership and invitations                                 |
| GET leaderboard                               | Top 10 by default or top 100 with `limit=100`. Supply a membership-protected room ID with `room`  |
| POST runs/start, runs/submit                  | Issue a rules-versioned ticket, then verify its replay and update all eligible rankings           |

## Storage and verification

- Passkey registration and sign-in require device user verification. Challenges expire in five minutes and are spent on verification. Sessions expire after 30 days. Successful recovery rotates the backup code, invalidates old credentials and revokes prior sessions.
- An authenticated run has 72 hours to submit its recorded flight inputs, including offline delays. Keep the same ticket ID when retrying. A verified submission returns the original result on subsequent requests. Expired unsubmitted tickets, sessions and challenges are purged on writes at most hourly per hosted worker.
- Only the shared simulation determines the score. Inputs are discarded after verification. A valid replay proves the recorded sequence can produce the score. It does not certify human input.
- Only members can read a private leaderboard. Membership must be continuous from the beginning of the run through submission. Leaving a room removes its ranking and pending entries. New members can begin scoring from their next run.
- Permanent records include account credentials, settings and verified results. Deleting a player cascades to owned rooms, memberships, scores, sessions and history. Database backups follow the configured backup expiry.

## Tests

Run `npm test` and, after building, `npm run e2e`. These default to isolated PGlite. CI sets TEST_SQL_CONNECTION_STRING to a disposable SQL Server database to exercise the hosted dialect. Never use a real player database for tests.
