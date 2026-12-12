import type { FullConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { createApp } from "../apps/api/app.js";
import { testDatabase } from "./database.js";

export default async function setup(config: FullConfig) {
  if (!existsSync("dist/web/index.html"))
    throw new Error("Run npm run build before browser tests.");
  const origin = new URL(config.projects[0].use.baseURL!);
  // Tests must never reuse a running server or its player data.
  const db = await testDatabase();
  const app = await createApp(db, origin);
  try {
    await app.listen({ host: "127.0.0.1", port: Number(origin.port) });
  } catch (error) {
    await app.close();
    throw error;
  }
  return async () => {
    await app.close();
  };
}
