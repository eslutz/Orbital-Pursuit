import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const command = process.argv[2];
if (!["info", "validate", "migrate"].includes(command))
  throw Error("Choose info, validate or migrate");
for (const name of ["FLYWAY_URL", "FLYWAY_USER", "FLYWAY_PASSWORD"])
  if (!process.env[name]) throw Error("Missing " + name);
const migrations = fileURLToPath(
  new URL("../infrastructure/database/migrations", import.meta.url),
);
const args = ["run", "--rm"];
if (process.env.FLYWAY_NETWORK)
  args.push("--network", process.env.FLYWAY_NETWORK);
for (const name of ["FLYWAY_URL", "FLYWAY_USER", "FLYWAY_PASSWORD"])
  args.push("-e", name);
args.push(
  "-v",
  migrations + ":/flyway/sql:ro",
  "redgate/flyway:13.14.0@sha256:e0631903e07f70a9e4fa841919ff41770f67d78675180d913fc9c7c05d5f8edf",
  "-locations=filesystem:/flyway/sql",
  "-schemas=orbital",
  "-defaultSchema=orbital",
  "-cleanDisabled=true",
  "-baselineOnMigrate=false",
  "-validateMigrationNaming=true",
  "-failOnMissingLocations=true",
  "-connectRetries=3",
  command,
);
const result = spawnSync("docker", args, { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
