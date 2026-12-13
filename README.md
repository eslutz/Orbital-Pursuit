# Orbital Pursuit

Fly a satellite around a target, photograph its sunlit faces and improve each image before time, fuel or exposures run out. All four missions are playable as a guest. A passkey and unique callsign unlock personal bests, global rankings and private competitions.

## Run locally

On Windows, after the game is built, double-click [Play Orbital Pursuit.cmd](Play%20Orbital%20Pursuit.cmd) and open [localhost:3000](http://localhost:3000). Leave the launcher window open while playing.

To install or rebuild, use Node 26 LTS and npm from the project root. These examples use PowerShell.

```powershell
npm ci
npm run build
$env:HOST = '127.0.0.1'
$env:PORT = '3000'
$env:ORIGIN = 'http://localhost:3000'
npm start
```

Open [localhost:3000](http://localhost:3000) and select **Start campaign**. Leave **Skip tutorials** unchecked to practice. Use the exact hostname and port configured in ORIGIN so WebAuthn and session requests match. By default, `npm start` saves accounts, rankings and rooms in the local PostgreSQL data directory `.orbital.local/`. Run only one standalone instance per data directory. Browser guest history and device preferences are separate.

For hot reload use two terminals. Set ORIGIN to `http://localhost:5173` for the API and run `npm run api`. Run `npm run dev` in the other terminal and open [localhost:5173](http://localhost:5173). Vite proxies API requests to port 3000. This development API uses a disposable in-memory database unless you supply a connection string.

### Windows fallback for inactive Node shims

On the original development machine, if the Node version manager has no active runtime, use the installed binaries directly. This only adjusts the current PowerShell session. Dependencies are already usable if node_modules exists and the lockfile is unchanged.

```powershell
$nodeDir = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
$nodeExe = "$nodeDir/node.exe"
$npmCli = "$HOME/AppData/Local/Author Software/nvm/installs/v26.13.0/node_modules/npm/bin/npm-cli.js"
$env:Path = "$nodeDir;$env:Path"
& $nodeExe $npmCli --version
& $nodeExe $npmCli run build
$env:HOST = '127.0.0.1'
$env:PORT = '3000'
$env:ORIGIN = 'http://localhost:3000'
& $nodeExe $npmCli start
```

Use `& $nodeExe $npmCli ci` for a fresh install. Other npm commands use the same prefix.

## Flight controls

| Action | Keyboard | Controller | Touch |
|---|---|---|---|
| Push right / left | Left / Right or A / D | Left / right | Left / right |
| Speed up / slow down | Up / Down or W / S | Up / down | Up / down |
| Move away / toward in levels 3 and 4 | Q / E | Left / right shoulder | Q / E |
| Capture once | Space | Bottom face button | Capture |
| Toggle zoom | C | Top face button | Camera mode |
| Pause | Escape | Menu | Pause |
| Advance training | Enter | View or select Next | Next |

The sun moves and the clock counts down immediately in each tutorial, live attempt and retry. Your satellite stays at its starting position until you press a key or tap the movement prompt. A first thruster press or photo also starts motion and applies that action immediately. If training fails, choose **Retry tutorial** or **Skip tutorial**. Neither costs a campaign attempt.

The solid cyan line connects the satellites. The yellow line indicates sunlight. The left thruster pushes right. Up speeds you up along your current trajectory. Down slows you down without reversing direction. Use short burns to widen or tighten the loop. The dashed path appears after the first thrust that changes your orbit. Hold to reshape it, then release to coast along it. Make small corrections. In levels 2 and 4 the target changes velocity once.

Stay inside the **50 km** blue ring and outside the **10 km** red hard deck for photographs. Green is optimal, yellow counts, red is invalid. Each number around the target is the extra score available for that face. One exposure may improve several faces. Every shot uses one of ten blocks, including misses. After covering every face, continue improving your score until the attempt ends. Crossing the hard deck still fails an attempt. Use the gallery to inspect your best images.

Settings include bindings, stick dead zone, touch size and placement, left-handed controls, vibration, music and effects, display quality, resolution, text size, contrast, motion and quality symbols. Browser and hardware support determine controller, installation, fullscreen, haptic and passkey availability.

## Rankings and persistence

- **Sign in** to register a callsign and passkey. Use **Copy code** or **Save** to save the one-time recovery code privately. The text file contains only the code. Without a usable passkey or that code the account cannot be recovered. Use a stable HTTPS hostname for real players. Plain HTTP on another device's LAN IP cannot provide the same passkey flow as localhost.
- Join a competition before starting a ranked run. Each verified campaign updates the global board and eligible private boards if it beats the account's previous best. Use [leaderboard display](http://localhost:3000/leaderboard/display) for a second monitor.
- Hosted play uses Azure Static Web Apps Free with managed Functions and an existing Azure SQL free database. See [Azure setup](docs/AZURE.md) for separate migration and runtime credentials. Guests play without an API connection. Rankings refresh on demand.

## Verification

```powershell
npm run check
npm run lint
npm run format:check
npm test
npm run build
npm run build:api
npx playwright install chromium
npm run e2e
```

Browser testing starts an isolated app with an in-memory database on localhost port 31781. Use `CHROME_BIN` to select an existing Chromium executable. The deterministic winning fixture in packages/simulation plays all four levels from recorded control inputs. Hardware testing remains necessary for physical devices and browser performance.

## Documentation

- [Game design, scoring, controls and acceptance checks](docs/GAME_PLAN.md)
- [API setup, endpoints and verification](docs/API.md)
- [Azure resources, CI/CD, free-tier limits and rollback](docs/AZURE.md)

The deployment workflow packages the built game and API. Keep private media, conference audio analysis and the standalone design studies outside the published directory.

## License

The source code and documentation are available under the [MIT License](LICENSE). Original artwork, models, recordings and music are excluded from that grant. Third-party assets retain their [individual licenses and credits](assets/licenses/README.md).

See the [shared contributing guidelines](https://github.com/eslutz/.github/blob/HEAD/CONTRIBUTING.md), [project development notes](docs/DEVELOPMENT.md), and [security policy](SECURITY.md).
