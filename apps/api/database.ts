import { readFile, readdir } from "node:fs/promises";
import { openSql } from "./sql.js";
type Query = string | { local: string; azure: string };
const localQuery = (q: Query) =>
  (typeof q === "string" ? q : q.local).replaceAll("orbital.", "");

export type Rows = <T = Record<string, unknown>>(
  statement: Query,
  values?: unknown[],
) => Promise<T[]>;
export interface Database {
  azure?: boolean;
  rows: Rows;
  transaction<T>(fn: (query: Rows) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function openDatabase(
  connection = process.env.SQL_CONNECTION_STRING,
  dataDirectory?: string,
): Promise<Database> {
  if (!connection) {
    if (process.env.NODE_ENV === "production" || process.env.WEBSITE_SITE_NAME)
      throw new Error(
        "SQL_CONNECTION_STRING is required for a deployed instance",
      );
    const { PGlite } = await import("@electric-sql/pglite");
    const db = new PGlite(dataDirectory);
    await db.waitReady;
    return {
      rows: async <T>(sql: Query, values?: unknown[]) =>
        (await db.query<T>(localQuery(sql), values)).rows,
      transaction: (fn) =>
        db.transaction(async (tx) =>
          fn(
            async <T>(sql: Query, values?: unknown[]) =>
              (await tx.query<T>(localQuery(sql), values)).rows,
          ),
        ),
      close: () => db.close(),
    };
  }
  return openSql(connection);
}

export async function migrateLocal(db: Database) {
  if (db.azure) throw new Error("Use Flyway for SQL Server");
  const dir = new URL("./migrations/", import.meta.url);
  await db.rows(
    "CREATE TABLE IF NOT EXISTS schema_versions (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())",
  );
  await db.transaction(async (rows) => {
    await rows("LOCK TABLE schema_versions IN EXCLUSIVE MODE");
    for (const file of (await readdir(dir))
      .filter((f) => /^\d+_.*\.sql$/.test(f))
      .sort()) {
      if (
        (await rows("SELECT name FROM schema_versions WHERE name=$1", [file]))
          .length
      )
        continue;
      const sql = await readFile(new URL(file, dir), "utf8");
      // Migration files use plain DDL, with each statement ending at a newline.
      for (const part of sql.split(/;[ \t]*(?:\r?\n|$)/))
        if (part.trim()) await rows(part);
      await rows("INSERT INTO schema_versions (name) VALUES ($1)", [file]);
    }
  });
}

export async function cleanup(db: Database) {
  if (db.azure) {
    await db.transaction(async (rows) => {
      await rows(`
      DELETE FROM orbital.challenges WHERE expires < SYSUTCDATETIME();
      DELETE FROM orbital.sessions WHERE expires < SYSUTCDATETIME();
      DELETE rc FROM orbital.run_competitions rc JOIN orbital.campaign_runs r ON rc.run=r.id WHERE r.finished_at IS NULL AND r.expires < SYSUTCDATETIME();
      DELETE FROM orbital.campaign_runs WHERE finished_at IS NULL AND expires < SYSUTCDATETIME();`);
    });
    return;
  }
  await db.rows("DELETE FROM challenges WHERE expires < now()");
  await db.rows("DELETE FROM sessions WHERE expires < now()");
  await db.rows(
    "DELETE FROM campaign_runs WHERE finished_at IS NULL AND expires < now()",
  );
}
