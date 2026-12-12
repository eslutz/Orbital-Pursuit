import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  generateRegistrationOptions,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Database } from "./database.js";
import {
  ApiFailure,
  body,
  hash,
  requireValue,
  session,
  sessionHash,
  token,
} from "./common.js";
import { profile } from "./profile.js";

type Challenge = {
  challenge: string;
  action: "register" | "recover" | "add" | "login";
  player: string;
  callsign: string;
  recovery_hash: string;
};
const invalid = "Passkey verification failed. Try again.";
const dbConflict = "That callsign is already registered.";
const recovery = () =>
  randomBytes(16).toString("hex").match(/.{4}/g)!.join("-").toUpperCase();
const hashRecovery = (code: string) =>
  hash(code.replace(/[\s-]/g, "").toUpperCase());
const authLimits = {
  config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
};

export function authRoutes(app: FastifyInstance, db: Database, origin: URL) {
  const rpID = origin.hostname;
  const cookie = {
    path: "/api",
    secure: origin.protocol === "https:",
    httpOnly: true,
    sameSite: "strict" as const,
  };

  app.post("/api/auth/start", authLimits, async (req, reply) => {
    const { action, callsign, code } = body(req);
    const nonce = token();
    let player: string | null = null;
    let name: string | null = null;
    let proof: string | null = null;
    let options;
    if (action === "login") {
      options = await generateAuthenticationOptions({
        rpID,
        userVerification: "required",
      });
    } else {
      if (action === "add") {
        player = await session(req, db.rows);
        const [owner] = await db.rows<{ callsign: string }>(
          `SELECT callsign FROM orbital.players WHERE id=$1`,
          [player],
        );
        requireValue(owner, invalid, 401);
        name = owner.callsign;
      } else {
        requireValue(action === "recover" || action === "register");
        requireValue(
          typeof callsign === "string" &&
            /^[a-zA-Z0-9_-]{2,20}$/.test(callsign),
          "Choose 2–20 letters, numbers, underscores or hyphens.",
        );
        if (action === "register") {
          const existing = await db.rows(
            `SELECT 1 FROM orbital.players WHERE lower(callsign)=lower($1)`,
            [callsign],
          );
          requireValue(!existing.length, dbConflict, 409);
          player = randomUUID();
          name = callsign;
        } else {
          requireValue(typeof code === "string" && code.length <= 100);
          proof = hashRecovery(code);
          const [owner] = await db.rows<{ id: string; callsign: string }>(
            `SELECT id,callsign FROM orbital.players WHERE lower(callsign)=lower($1) AND recovery_hash=$2`,
            [callsign, proof],
          );
          requireValue(owner, "Invalid callsign or recovery code.", 401);
          player = owner.id;
          name = owner.callsign;
        }
      }
      const keys = await db.rows<{ id: string }>(
        `SELECT cred_id AS id FROM orbital.passkeys WHERE player=$1`,
        [player],
      );
      options = await generateRegistrationOptions({
        rpName: "Orbital Pursuit",
        rpID,
        userName: name,
        userID: new TextEncoder().encode(player),
        excludeCredentials: keys,
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "required",
        },
      });
    }
    await db.rows(
      `INSERT INTO orbital.challenges (hash,challenge,action,player,callsign,recovery_hash) VALUES ($1,$2,$3,$4,$5,$6)`,
      [hash(nonce), options.challenge, action, player, name, proof],
    );
    reply.setCookie("claim", nonce, { ...cookie, maxAge: 300 });
    return options;
  });

  app.post("/api/auth/finish", authLimits, async (req, reply) => {
    const { credential } = body(req);
    const [pending] = await db.rows<Challenge>(
      {
        local: `DELETE FROM orbital.challenges WHERE hash=$1 AND expires>now() RETURNING *`,
        azure: `DELETE FROM orbital.challenges OUTPUT deleted.* WHERE hash=$1 AND expires>SYSUTCDATETIME()`,
      },
      [hash(req.cookies.claim || "")],
    );
    reply.clearCookie("claim", cookie);
    requireValue(pending, "Sign-in expired. Please start again.", 401);
    requireValue(
      credential &&
        typeof credential === "object" &&
        "id" in credential &&
        typeof credential.id === "string",
    );
    const credentialID = credential.id;
    const expected = {
      expectedChallenge: pending.challenge,
      expectedOrigin: origin.origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    };
    const sid = token();
    const failure = () => {
      throw new ApiFailure(401, invalid);
    };
    const response = await db.transaction(async (rows) => {
      let recoveryCode;
      let player = pending.player;
      if (pending.action === "login") {
        const [key] = await rows<{
          player: string;
          public_key: string;
          counter: number;
        }>(
          {
            local: `SELECT player,public_key,counter FROM orbital.passkeys WHERE cred_id=$1 FOR UPDATE`,
            azure: `SELECT player,public_key,counter FROM orbital.passkeys WITH (UPDLOCK,HOLDLOCK) WHERE cred_id=$1`,
          },
          [credential.id],
        );
        requireValue(key, invalid, 401);
        const assertion = await verifyAuthenticationResponse({
          ...expected,
          response: credential as AuthenticationResponseJSON,
          credential: {
            id: credentialID,
            publicKey: Buffer.from(key.public_key, "base64url"),
            counter: Number(key.counter),
          },
        }).catch(failure);
        requireValue(assertion.verified, invalid, 401);
        player = key.player;
        await rows(`UPDATE orbital.passkeys SET counter=$1 WHERE cred_id=$2`, [
          assertion.authenticationInfo.newCounter,
          credential.id,
        ]);
      } else {
        const result = await verifyRegistrationResponse({
          ...expected,
          response: credential as RegistrationResponseJSON,
        }).catch(failure);
        requireValue(result.verified && result.registrationInfo, invalid, 401);
        const key = result.registrationInfo.credential;
        if (pending.action === "add") {
          await rows(
            {
              local: `SELECT id FROM orbital.players WHERE id=$1 FOR UPDATE`,
              azure: `SELECT id FROM orbital.players WITH (UPDLOCK,HOLDLOCK) WHERE id=$1`,
            },
            [player],
          );
          requireValue((await session(req, rows)) === player, invalid, 401);
        } else {
          recoveryCode = recovery();
          if (pending.action === "register") {
            const inserted = await rows(
              {
                local: `INSERT INTO orbital.players (id,callsign,recovery_hash)
              VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id`,
                azure: `INSERT INTO orbital.players (id,callsign,recovery_hash)
              OUTPUT inserted.id VALUES ($1,$2,$3)`,
              },
              [player, pending.callsign, hashRecovery(recoveryCode)],
            );
            requireValue(inserted.length, dbConflict, 409);
          } else {
            // Consume only after verifying a new credential. A canceled prompt leaves recovery usable.
            const updated = await rows(
              {
                local: `UPDATE orbital.players SET recovery_hash=$1 WHERE id=$2 AND recovery_hash=$3 RETURNING id`,
                azure: `UPDATE orbital.players SET recovery_hash=$1 OUTPUT inserted.id WHERE id=$2 AND recovery_hash=$3`,
              },
              [hashRecovery(recoveryCode), player, pending.recovery_hash],
            );
            requireValue(updated.length, "Recovery code expired.", 401);
            await rows(`DELETE FROM orbital.passkeys WHERE player=$1`, [
              player,
            ]);
            await rows(`DELETE FROM orbital.sessions WHERE player=$1`, [
              player,
            ]);
          }
        }
        await rows(
          `INSERT INTO orbital.passkeys (cred_id,player,public_key,counter) VALUES ($1,$2,$3,$4)`,
          [
            key.id,
            player,
            Buffer.from(key.publicKey).toString("base64url"),
            key.counter,
          ],
        );
      }
      await rows(`DELETE FROM orbital.sessions WHERE hash=$1`, [
        sessionHash(req),
      ]);
      await rows(
        {
          local: `INSERT INTO orbital.sessions (hash,player,expires) VALUES ($1,$2,now()+interval '30 days')`,
          azure: `INSERT INTO orbital.sessions (hash,player,expires) VALUES ($1,$2,DATEADD(day,30,SYSUTCDATETIME()))`,
        },
        [hash(sid), player],
      );
      return { profile: await profile(rows, player), recoveryCode };
    });
    reply.setCookie("orbit", sid, { ...cookie, maxAge: 30 * 86400 });
    return response;
  });

  app.post("/api/logout", async (req, reply) => {
    await db.rows(`DELETE FROM orbital.sessions WHERE hash=$1`, [
      sessionHash(req),
    ]);
    reply.clearCookie("orbit", cookie);
    return { ok: true };
  });
  app.post("/api/delete", async (req, reply) => {
    const player = await session(req, db.rows);
    await db.transaction(async (rows) => {
      await rows(`DELETE FROM orbital.challenges WHERE player=$1`, [player]);
      await rows(
        {
          local: `DELETE FROM orbital.players WHERE id=$1`,
          azure: `DELETE FROM orbital.competition_members WHERE player=$1; DELETE FROM orbital.players WHERE id=$1`,
        },
        [player],
      );
    });
    reply.clearCookie("orbit", cookie);
    return { ok: true };
  });
  app.post("/api/reset-code", authLimits, async (req) => {
    const player = await session(req, db.rows);
    const recoveryCode = recovery();
    await db.rows(`UPDATE orbital.players SET recovery_hash=$1 WHERE id=$2`, [
      hashRecovery(recoveryCode),
      player,
    ]);
    return { recoveryCode };
  });
  app.post("/api/passkeys/remove", async (req) => {
    const player = await session(req, db.rows);
    const { id } = body(req);
    requireValue(typeof id === "string");
    await db.transaction(async (rows) => {
      await rows(
        {
          local: `SELECT id FROM orbital.players WHERE id=$1 FOR UPDATE`,
          azure: `SELECT id FROM orbital.players WITH (UPDLOCK,HOLDLOCK) WHERE id=$1`,
        },
        [player],
      );
      const keep = await rows(
        `SELECT 1 FROM orbital.passkeys WHERE player=$1 AND cred_id<>$2`,
        [player, id],
      );
      requireValue(keep.length, "Add another passkey first.");
      await rows(
        `DELETE FROM orbital.passkeys WHERE player=$1 AND cred_id=$2`,
        [player, id],
      );
    });
    return { ok: true };
  });
}
