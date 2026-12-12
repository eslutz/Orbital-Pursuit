import sql from "mssql";
import { openDatabase } from "../apps/api/database.js";

// Never run fixtures or DDL against an Azure database or a player's local data.
export async function testDatabase() {
  const connection = process.env.TEST_SQL_CONNECTION_STRING;
  if (!connection) return openDatabase("");
  const config = sql.ConnectionPool.parseConnectionString(connection);
  if (config.server !== "127.0.0.1" || config.database !== "orbitaltest")
    throw Error("Tests require a disposable orbitaltest database on loopback");
  return openDatabase(connection);
}
