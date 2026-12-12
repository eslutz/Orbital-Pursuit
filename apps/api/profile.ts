import type { Profile, Room, Run, Ranking } from "./types.js";
import type { Rows } from "./database.js";
import { requireValue } from "./common.js";

export async function roomsFor(rows: Rows, player: string): Promise<Room[]> {
  // Only the competition owner receives its invitation code.
  return rows<Room>(
    {
      local: `
    SELECT c.id, c.name, c.owner=$1 AS owner,
           CASE WHEN c.owner=$1 THEN c.code ELSE NULL END AS code,
           array_agg(p.callsign ORDER BY p.callsign) AS members
    FROM orbital.competition_members mine
    JOIN orbital.competitions c ON mine.competition=c.id
    JOIN orbital.competition_members all_members ON all_members.competition=c.id
    JOIN orbital.players p ON p.id=all_members.player
    WHERE mine.player=$1
    GROUP BY c.id ORDER BY lower(c.name), c.id`,
      azure: `SELECT c.id, c.name, CAST(CASE WHEN c.owner=$1 THEN 1 ELSE 0 END AS bit) AS owner,
           CASE WHEN c.owner=$1 THEN c.code ELSE NULL END AS code,
           '["'+STRING_AGG(CAST(p.callsign AS varchar(max)),'","') WITHIN GROUP(ORDER BY p.callsign)+'"]' AS members
    FROM orbital.competition_members mine
    JOIN orbital.competitions c ON mine.competition=c.id
    JOIN orbital.competition_members all_members ON all_members.competition=c.id
    JOIN orbital.players p ON p.id=all_members.player
    WHERE mine.player=$1
    GROUP BY c.id,c.name,c.owner,c.code ORDER BY lower(c.name), c.id`,
    },
    [player],
  );
}

export async function leaderboard(rows: Rows, room: string, limit: number) {
  return rows<Ranking>(
    {
      local: `
    SELECT p.callsign, e.score, (rank() OVER (ORDER BY e.score DESC))::int AS rank,
      r.finished_at AS date, r.results, r.bonus
    FROM orbital.${room ? "competition_scores" : "leaderboard_entries"} e
    JOIN orbital.players p ON e.player=p.id
    JOIN orbital.campaign_runs r ON r.id=e.run
    ${room ? "WHERE e.competition=$2" : ""}
    ORDER BY e.score DESC, r.finished_at, r.id LIMIT $1`,
      azure: `SELECT TOP ($1) p.callsign, e.score, CAST(rank() OVER (ORDER BY e.score DESC) AS int) AS rank,
      r.finished_at AS date, r.results, r.bonus
    FROM orbital.${room ? "competition_scores" : "leaderboard_entries"} e
    JOIN orbital.players p ON e.player=p.id
    JOIN orbital.campaign_runs r ON r.id=e.run
    ${room ? "WHERE e.competition=$2" : ""}
    ORDER BY e.score DESC, r.finished_at, r.id`,
    },
    room ? [limit, room] : [limit],
  );
}

export async function profile(rows: Rows, player: string): Promise<Profile> {
  const [identity] = await rows<
    Pick<Profile, "callsign" | "best" | "preferences" | "rank">
  >(
    {
      local: `
    SELECT callsign, preferences, COALESCE(e.score,0) AS best,
      CASE WHEN e.score IS NULL THEN NULL ELSE
        (SELECT count(*)::int + 1 FROM orbital.leaderboard_entries WHERE score > e.score)
      END AS rank FROM orbital.players p LEFT JOIN orbital.leaderboard_entries e ON e.player=p.id WHERE p.id=$1`,
      azure: `SELECT callsign, preferences, COALESCE(e.score,0) AS best,
      CASE WHEN e.score IS NULL THEN NULL ELSE
        (SELECT count(*) + 1 FROM orbital.leaderboard_entries WHERE score > e.score)
      END AS rank FROM orbital.players p LEFT JOIN orbital.leaderboard_entries e ON e.player=p.id WHERE p.id=$1`,
    },
    [player],
  );
  requireValue(identity, "Session no longer available.", 401);
  const history = await rows<Run>(
    {
      local: `
    SELECT id, score, bonus, results, finished_at AS date FROM orbital.campaign_runs
    WHERE player=$1 AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 100`,
      azure: `SELECT TOP (100) id, score, bonus, results, finished_at AS date FROM orbital.campaign_runs
    WHERE player=$1 AND finished_at IS NOT NULL ORDER BY finished_at DESC`,
    },
    [player],
  );
  const passkeys = await rows<Profile["passkeys"][number]>(
    `SELECT cred_id AS id, registered_at AS date FROM orbital.passkeys WHERE player=$1 ORDER BY registered_at`,
    [player],
  );
  return {
    ...identity,
    rooms: await roomsFor(rows, player),
    history,
    passkeys,
  };
}
