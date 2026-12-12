import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  RULES_VERSION,
  verifyReplay,
} from "../../packages/simulation/index.js";
import { ApiFailure, body, requireValue, session, uid } from "./common.js";
import type { Database } from "./database.js";
import type { Run, Ticket } from "./types.js";

export function runRoutes(app: FastifyInstance, db: Database) {
  app.post(
    "/api/runs/start",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req) => {
      const player = await session(req, db.rows);
      return db.transaction(async (rows) => {
        const [ticket] = await rows<Ticket>(
          {
            local: `
        INSERT INTO orbital.campaign_runs (id,player,rules) VALUES ($1,$2,$3)
        RETURNING id,rules,expires`,
            azure: `INSERT INTO orbital.campaign_runs (id,player,rules) OUTPUT inserted.id,inserted.rules,inserted.expires VALUES ($1,$2,$3)`,
          },
          [randomUUID(), player, RULES_VERSION],
        );
        await rows(
          `INSERT INTO orbital.run_competitions (run,competition,player)
        SELECT $1,competition,player FROM orbital.competition_members WHERE player=$2`,
          [ticket.id, player],
        );
        return ticket;
      });
    },
  );

  app.post(
    "/api/runs/submit",
    {
      bodyLimit: 2 * 1024 * 1024,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    },
    async (req) => {
      const player = await session(req, db.rows);
      const { id, events } = body(req);
      uid(id);
      return db.transaction(async (rows) => {
        const [run] = await rows<Run & { rules: string; expired: boolean }>(
          {
            local: `
        SELECT id, rules, expires<=now() AS expired, score, bonus, results, finished_at AS date
        FROM orbital.campaign_runs WHERE id=$1 AND player=$2 FOR UPDATE`,
            azure: `SELECT id, rules, CASE WHEN expires<=SYSUTCDATETIME() THEN 1 ELSE 0 END AS expired, score, bonus, results, finished_at AS date
        FROM orbital.campaign_runs WITH (UPDLOCK,HOLDLOCK) WHERE id=$1 AND player=$2`,
          },
          [id, player],
        );
        requireValue(run, "Unknown ranked campaign.", 404);
        // A lost response must not duplicate or change a previously verified result.
        if (run.date)
          return {
            id: run.id,
            score: run.score,
            bonus: run.bonus,
            results: run.results,
            date: run.date,
          };
        requireValue(!run.expired, "Ranked campaign expired.", 410);
        requireValue(
          run.rules === RULES_VERSION,
          "Scoring rules changed. Start a new run.",
          409,
        );
        let state;
        try {
          state = verifyReplay(events);
        } catch {
          throw new ApiFailure(
            422,
            "The campaign replay is invalid or incomplete.",
          );
        }

        const [verified] = await rows<Run>(
          {
            local: `
        UPDATE orbital.campaign_runs SET finished_at=clock_timestamp(),score=$1,bonus=$2,results=$3 WHERE id=$4
        RETURNING id,score,bonus,results,finished_at AS date`,
            azure: `UPDATE orbital.campaign_runs SET finished_at=SYSUTCDATETIME(),score=$1,bonus=$2,results=$3 OUTPUT inserted.id,inserted.score,inserted.bonus,inserted.results,inserted.finished_at AS date WHERE id=$4`,
          },
          [state.total, state.bonus, JSON.stringify(state.results), run.id],
        );
        await rows(
          {
            local: `INSERT INTO orbital.leaderboard_entries (player,run,score) VALUES ($1,$2,$3)
        ON CONFLICT (player) DO UPDATE SET run=EXCLUDED.run, score=EXCLUDED.score
        WHERE leaderboard_entries.score < EXCLUDED.score`,
            azure: `MERGE orbital.leaderboard_entries WITH(HOLDLOCK) AS dest
USING (VALUES ($1,$2,$3)) AS src(player,run,score) ON dest.player=src.player
WHEN MATCHED AND dest.score<src.score THEN UPDATE SET run=src.run,score=src.score
WHEN NOT MATCHED THEN INSERT(player,run,score) VALUES(src.player,src.run,src.score);`,
          },
          [player, id, state.total],
        );
        await rows(
          {
            local: `INSERT INTO orbital.competition_scores (competition,player,run,score)
        SELECT competition,player,run,$1 FROM orbital.run_competitions WHERE run=$2
        ON CONFLICT (competition,player) DO UPDATE SET run=EXCLUDED.run, score=EXCLUDED.score
        WHERE competition_scores.score < EXCLUDED.score`,
            azure: `MERGE orbital.competition_scores WITH(HOLDLOCK) AS dest
USING (SELECT competition,player,run,$1 AS score FROM orbital.run_competitions WHERE run=$2) AS src
ON dest.competition=src.competition AND dest.player=src.player
WHEN MATCHED AND dest.score<src.score THEN UPDATE SET run=src.run,score=src.score
WHEN NOT MATCHED THEN INSERT(competition,player,run,score) VALUES(src.competition,src.player,src.run,src.score);`,
          },
          [state.total, id],
        );
        // Scores and per-level summaries are kept. Inputs and old room snapshots are not.
        await rows(`DELETE FROM orbital.run_competitions WHERE run=$1`, [id]);
        return verified;
      });
    },
  );
}
