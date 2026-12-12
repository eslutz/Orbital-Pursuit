import { randomInt, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { body, requireValue, session, uid } from "./common.js";
import type { Database, Rows } from "./database.js";
import { leaderboard, roomsFor } from "./profile.js";

function invitationCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(
    { length: 10 },
    () => alphabet[randomInt(alphabet.length)],
  ).join("");
}
async function join(rows: Rows, id: string, player: string) {
  await rows(
    {
      local: `INSERT INTO orbital.competition_members (competition,player) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      azure: `IF NOT EXISTS(SELECT 1 FROM orbital.competition_members WITH(UPDLOCK,HOLDLOCK) WHERE competition=$1 AND player=$2) INSERT INTO orbital.competition_members(competition,player) VALUES($1,$2)`,
    },
    [id, player],
  );
  return (await roomsFor(rows, player)).find((r) => r.id === id);
}
export function roomRoutes(app: FastifyInstance, db: Database) {
  app.get("/api/leaderboard", async (req) => {
    const { room, limit } = req.query as Record<string, string>;
    const size = limit === "100" ? 100 : 10;
    if (!room) return leaderboard(db.rows, "", size);
    const player = await session(req, db.rows);
    return db.transaction(async (rows) => {
      const membership = await rows(
        {
          local: `SELECT 1 FROM orbital.competition_members WHERE competition=$1 AND player=$2 FOR SHARE`,
          azure: `SELECT 1 FROM orbital.competition_members WITH (HOLDLOCK) WHERE competition=$1 AND player=$2`,
        },
        [uid(room), player],
      );
      requireValue(
        membership.length,
        "Join this competition to view its rankings.",
        403,
      );
      return leaderboard(rows, room, size);
    });
  });
  app.post("/api/rooms/create", async (req) => {
    const player = await session(req, db.rows);
    const { name } = body(req);
    requireValue(
      typeof name === "string" &&
        /^[\p{L}\p{N} ._#-]{1,40}$/u.test(name.trim()),
      "Use 1–40 letters, numbers, spaces, dots, underscores, # or hyphens.",
    );
    return db.transaction(async (rows) => {
      const id = randomUUID();
      await rows(
        `INSERT INTO orbital.competitions (id,name,owner,code) VALUES ($1,$2,$3,$4)`,
        [id, name.trim(), player, invitationCode()],
      );
      return join(rows, id, player);
    });
  });
  app.post(
    "/api/rooms/join",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req) => {
      const player = await session(req, db.rows);
      const { code } = body(req);
      requireValue(typeof code === "string" && code.length <= 20);
      return db.transaction(async (rows) => {
        const [room] = await rows<{ id: string }>(
          {
            local: `SELECT id FROM orbital.competitions WHERE code=$1 FOR SHARE`,
            azure: `SELECT id FROM orbital.competitions WITH (HOLDLOCK) WHERE code=$1`,
          },
          [code.trim().toUpperCase()],
        );
        requireValue(room, "Invalid or expired invitation code.", 404);
        return join(rows, room.id, player);
      });
    },
  );
  app.post("/api/rooms/manage", async (req) => {
    const player = await session(req, db.rows);
    const { id, action, callsign } = body(req);
    uid(id);
    await db.transaction(async (rows) => {
      const [room] = await rows<{ owner: string }>(
        {
          local: `SELECT owner FROM orbital.competitions WHERE id=$1 FOR UPDATE`,
          azure: `SELECT owner FROM orbital.competitions WITH (UPDLOCK,HOLDLOCK) WHERE id=$1`,
        },
        [id],
      );
      requireValue(room, "Competition not found.", 404);
      if (action === "leave") {
        requireValue(
          room.owner !== player,
          "Owners can delete their competition.",
        );
        await rows(
          `DELETE FROM orbital.competition_members WHERE competition=$1 AND player=$2`,
          [id, player],
        );
        return;
      }
      requireValue(room.owner === player, "Owner access required.", 403);
      if (action === "delete")
        await rows(`DELETE FROM orbital.competitions WHERE id=$1`, [id]);
      else if (action === "remove") {
        requireValue(typeof callsign === "string");
        const deleted = await rows(
          {
            local: `DELETE FROM orbital.competition_members m USING players p
          WHERE m.competition=$1 AND p.id=m.player AND p.callsign=$2 AND p.id<>$3 RETURNING m.player`,
            azure: `DELETE m OUTPUT deleted.player FROM orbital.competition_members m JOIN orbital.players p ON p.id=m.player WHERE m.competition=$1 AND p.callsign=$2 AND p.id<>$3`,
          },
          [id, callsign, player],
        );
        requireValue(deleted.length, "Member unavailable.", 404);
      } else {
        requireValue(action === "rotate" || action === "revoke");
        await rows(`UPDATE orbital.competitions SET code=$1 WHERE id=$2`, [
          action === "rotate" ? invitationCode() : null,
          id,
        ]);
      }
    });
    return { ok: true };
  });
}
