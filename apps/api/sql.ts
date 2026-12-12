import sql from "mssql";
import type { Database, Rows } from "./database.js";

// Open lazily so health probes and unsigned session checks never resume SQL.
export function openSql(connection: string | sql.config): Database {
  const config =
    typeof connection === "string"
      ? sql.ConnectionPool.parseConnectionString(connection)
      : connection;
  const pool = new sql.ConnectionPool({
    ...config,
    connectionTimeout: 15000,
    requestTimeout: 12000,
    pool: {
      min: 0,
      max: 4,
      idleTimeoutMillis: 5000,
      acquireTimeoutMillis: 16000,
    },
    options: {
      ...config.options,
      encrypt: true,
      trustServerCertificate:
        config.server === "127.0.0.1" &&
        config.options?.trustServerCertificate === true,
    },
  });
  pool.on("error", () => console.error("SQL connection dropped"));
  let connecting: Promise<sql.ConnectionPool> | undefined;
  function connect() {
    return (connecting ??= pool.connect().catch((error) => {
      connecting = undefined;
      throw error;
    }));
  }
  function query(tx?: sql.Transaction): Rows {
    return async <T>(
      statement: Parameters<Rows>[0],
      values: unknown[] = [],
    ) => {
      const request = tx ? tx.request() : (await connect()).request();
      values.forEach((value, i) =>
        request.input(
          "p" + (i + 1),
          typeof value === "number" ? sql.BigInt : sql.NVarChar(sql.MAX),
          value,
        ),
      );
      const source =
        typeof statement === "string" ? statement : statement.azure;
      const result = await request.query<T>(source.replace(/\$(\d+)/g, "@p$1"));
      const records = result.recordset ?? [];
      for (const row of records) {
        const record = row as Record<string, unknown>;
        for (const key of ["preferences", "results", "members"]) {
          if (typeof record[key] === "string")
            record[key] = JSON.parse(record[key]);
        }
      }
      return records;
    };
  }
  return {
    azure: true,
    rows: query(),
    async transaction(fn) {
      const tx = (await connect()).transaction();
      await tx.begin();
      try {
        const result = await fn(query(tx));
        await tx.commit();
        return result;
      } catch (error) {
        await tx.rollback().catch(() => {});
        throw error;
      }
    },
    close: () => pool.close(),
  };
}
