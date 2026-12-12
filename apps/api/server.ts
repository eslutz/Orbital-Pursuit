import { createApp } from "./app.js";
import { openDatabase } from "./database.js";

const port = Number(process.env.PORT || 3000);
const standalone = process.env.npm_lifecycle_event !== "api";
const devPort = standalone ? port : 5173;
const origin = new URL(process.env.ORIGIN || `http://localhost:${devPort}`);
const dataDirectory = standalone ? ".orbital.local" : undefined;
const app = await createApp(
  await openDatabase(process.env.SQL_CONNECTION_STRING, dataDirectory),
  origin,
);
if (!process.env.SQL_CONNECTION_STRING)
  console.warn(
    standalone
      ? "Standalone player database: .orbital.local"
      : "Local PostgreSQL is in memory. Restart clears dev accounts and scores.",
  );
await app.listen({ port, host: process.env.HOST || "0.0.0.0" });
console.info(
  `Orbital Pursuit API listening on port ${port}. Passkey origin: ${origin.origin}`,
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    void app.close();
  });
