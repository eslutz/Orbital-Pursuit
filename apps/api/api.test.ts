import { HttpRequest } from "@azure/functions";
import { dispatch } from "./functions.js";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { winningReplay } from "../../packages/simulation/winning-fixture.ts";
import { createApp } from "./app.js";
import { testDatabase } from "../../tests/database.js";
import { migrateLocal, type Database } from "./database.js";
import { hash, token } from "./common.js";
import { cleanup } from "./database.js";

const origin = "http://localhost:5173";
let db: Database;
let app: Awaited<ReturnType<typeof createApp>>;
let alice: string;
let bob: string;

async function fixture(callsign: string) {
  const session = token();
  const user = randomUUID();
  await db.rows(
    `INSERT INTO orbital.players (id,callsign,recovery_hash) VALUES ($1,$2,$3)`,
    [user, callsign, hash(token())],
  );
  await db.rows(
    {
      local: `INSERT INTO orbital.sessions (player,hash,expires) VALUES ($1,$2,now()+interval '1 hour')`,
      azure: `INSERT INTO orbital.sessions (player,hash,expires) VALUES ($1,$2,DATEADD(hour,1,SYSUTCDATETIME()))`,
    },
    [user, hash(session)],
  );
  return session;
}
function call(route: string, player = "", payload?: Record<string, unknown>) {
  return app.inject({
    method: payload ? "POST" : "GET",
    url: "/api/" + route,
    payload,
    headers: { origin },
    cookies: { orbit: player },
  });
}

beforeAll(async () => {
  db = await testDatabase();
  app = await createApp(db, new URL(origin));
  if (!db.azure) await migrateLocal(db); // running migration twice is safe
  alice = await fixture("APOGEE");
  bob = await fixture("PERIGEE");
}, 30_000);
afterAll(async () => {
  if (app) await app.close();
});

it("accepts only same-origin JSON mutations and protects authenticated data", async () => {
  const health = await call("health");
  expect(health.json()).toEqual({ ok: true });
  expect(health.headers["content-security-policy"]).toContain(
    "script-src 'self'",
  );
  expect(health.headers["content-security-policy"]).toContain(
    "form-action 'self'",
  );
  expect((await call("me")).json()).toBeNull();
  expect((await call("runs/start", "", {})).statusCode).toBe(401);
  expect(
    (
      await app.inject({
        method: "POST",
        url: "/api/delete",
        payload: {},
        cookies: { orbit: alice },
        headers: { origin: "https://example.org" },
      })
    ).statusCode,
  ).toBe(403);
  expect(
    (await call("preferences", alice, { preferences: { volume: 0.4 } }))
      .statusCode,
  ).toBe(200);
  expect((await call("me", alice)).json().preferences).toEqual({ volume: 0.4 });
});

it("blocks duplicate callsigns, spends a challenge once and stores only the recovery hash", async () => {
  expect(
    (await call("auth/start", "", { action: "register", callsign: "apogee" }))
      .statusCode,
  ).toBe(409);
  const challenge = await call("auth/start", "", {
    action: "register",
    callsign: "Nadir",
  });
  expect(challenge.json().rp.id).toBe("localhost");
  const nonce = challenge.cookies.find((c) => c.name === "claim")!;
  expect(nonce.httpOnly).toBe(true);
  const fail = () =>
    app.inject({
      url: "/api/auth/finish",
      method: "POST",
      headers: { origin },
      cookies: { claim: nonce.value },
      payload: { credential: { id: "bogus" } },
    });
  expect((await fail()).statusCode).toBe(401);
  expect((await fail()).json().message).toContain("expired");
  const { recoveryCode } = (await call("reset-code", alice, {})).json();
  const stored = await db.rows(
    `SELECT recovery_hash FROM orbital.players WHERE callsign=$1`,
    ["APOGEE"],
  );
  expect(stored[0].recovery_hash).toBe(hash(recoveryCode.replaceAll("-", "")));
  const payload = { action: "recover", callsign: "apogee", code: recoveryCode };
  expect((await call("auth/start", "", payload)).statusCode).toBe(200);
  await call("reset-code", alice, {});
  expect((await call("auth/start", "", payload)).statusCode).toBe(401);
});

describe("competitions and ranked play", () => {
  it("separates expired tickets and old rules from current campaigns", async () => {
    const { id } = (await call("runs/start", alice, {})).json();
    await db.rows(
      `UPDATE orbital.campaign_runs SET rules='older' WHERE id=$1`,
      [id],
    );
    expect(
      (await call("runs/submit", alice, { id, events: [] })).statusCode,
    ).toBe(409);
    await db.rows(
      {
        local: `UPDATE orbital.campaign_runs SET expires=now()-interval '1 hour' WHERE id=$1`,
        azure: `UPDATE orbital.campaign_runs SET expires=DATEADD(hour,-1,SYSUTCDATETIME()) WHERE id=$1`,
      },
      [id],
    );
    expect(
      (await call("runs/submit", alice, { id, events: [] })).statusCode,
    ).toBe(410);
    await cleanup(db);
    expect(
      await db.rows(`SELECT 1 FROM orbital.campaign_runs WHERE id=$1`, [id]),
    ).toEqual([]);
  });

  it("limits room scores to continuous membership, shares tied ranks and revokes invites", async () => {
    const x = await fixture("Ceres");
    const y = await fixture("Callisto");
    const room = (await call("rooms/create", x, { name: "Test" })).json();
    const url = "leaderboard?room=" + room.id;
    const ticket = (await call("runs/start", y, {})).json();
    await call("rooms/join", y, { code: room.code });
    const events = winningReplay();
    expect(
      (await call("runs/submit", y, { id: ticket.id, events })).statusCode,
    ).toBe(200);
    expect((await call(url, x)).json()).toEqual([]);
    const run = (await call("runs/start", y, {})).json();
    await call("rooms/manage", y, { id: room.id, action: "leave" });
    await call("rooms/join", y, { code: room.code });
    await call("runs/submit", y, { id: run.id, events });
    expect((await call(url, x)).json()).toEqual([]);
    await call("rooms/manage", x, { id: room.id, action: "revoke" });
    expect(
      (await call("rooms/join", alice, { code: room.code })).statusCode,
    ).toBe(404);
    for (const player of [x, y]) {
      const { id } = (await call("runs/start", player, {})).json();
      await call("runs/submit", player, { id, events });
    }
    const ranks = (await call(url, x)).json();
    expect(ranks).toMatchObject([
      { callsign: "Ceres", rank: 1 },
      { callsign: "Callisto", rank: 1 },
    ]);
    for (const player of [x, y]) await call("delete", player, {});
  });

  it("restricts rooms and records authoritative player bests", async () => {
    const room = (await call("rooms/create", alice, { name: "Fly Me" })).json();
    expect(room.owner).toBe(true);
    const { id, code } = room;
    const board = "leaderboard?room=" + id + "&limit=100";
    expect((await call(board, bob)).statusCode).toBe(403);
    const joined = (await call("rooms/join", bob, { code })).json();
    expect(joined.code).toBeNull();
    expect(joined.members).toHaveLength(2);
    expect(
      (await call("rooms/manage", bob, { id, action: "delete" })).statusCode,
    ).toBe(403);
    await call("rooms/manage", alice, { id, action: "rotate" });
    expect((await call("rooms/join", bob, { code })).statusCode).toBe(404);
    const ticket = (await call("runs/start", bob, {})).json();
    const submit = { id: ticket.id, events: winningReplay(), score: 999999 };
    expect((await call("runs/submit", alice, submit)).statusCode).toBe(404);
    expect(
      (await call("runs/submit", bob, { id: ticket.id, events: [[0, 8]] }))
        .statusCode,
    ).toBe(422);
    const campaign = (await call("runs/submit", bob, submit)).json();
    expect(campaign.results).toHaveLength(4);
    expect(campaign.score).toBeGreaterThan(0);
    expect(campaign.score).toBeLessThanOrEqual(2200);
    expect((await call("runs/submit", bob, submit)).json()).toEqual(campaign);
    const second = (await call("runs/start", bob, {})).json();
    const resets = [
      [256, 1],
      [128, 1],
      [256, 1],
      [128, 1],
      [256, 1],
    ];
    expect(
      (await call("runs/submit", bob, { id: second.id, events: resets })).json()
        .score,
    ).toEqual(0);
    const me = (await call("me", bob)).json();
    expect(me.rank).toBe(1);
    expect(me.history).toHaveLength(2);
    expect(me.best).toBe(campaign.score);
    const rankings = (await call(board, alice)).json();
    expect(rankings).toHaveLength(1);
    expect(rankings[0].score).toBe(campaign.score);
    expect((await call("leaderboard")).json()).toEqual(rankings);
    expect(
      (
        await call("rooms/manage", alice, {
          id,
          action: "remove",
          callsign: "PERIGEE",
        })
      ).statusCode,
    ).toBe(200);
    expect((await call(board, bob)).statusCode).toBe(403);
    expect((await call(board, alice)).json()).toEqual([]);
    expect(
      (await call("rooms/manage", alice, { id, action: "delete" })).statusCode,
    ).toBe(200);
    expect((await call("delete", bob, {})).statusCode).toBe(200);
    expect((await call("me", bob)).json()).toBeNull();
    expect((await call("leaderboard")).json()).toEqual([]);
  });
});

it("forwards managed HTTP cookies and origin for multiple passkey requests", async () => {
  const send = (path: string, cookie: string, body: object) =>
    dispatch(
      new HttpRequest({
        method: "POST",
        url: origin + "/api/" + path,
        headers: { "content-type": "application/json", origin, cookie },
        body: { string: JSON.stringify(body) },
      }),
      app,
    );
  const start = await send("auth/start", "", { action: "login" });
  expect(start.status).toBe(200);
  const claim = start.cookies?.[0];
  expect(claim).toMatchObject({
    name: "claim",
    path: "/api",
    secure: true,
    httpOnly: true,
    sameSite: "Strict",
    maxAge: 300,
  });
  const finish = await send("auth/finish", "claim=" + claim!.value, {
    credential: { id: "bogus" },
  });
  expect(finish.status).toBe(401);
  expect(finish.body).not.toContain("expired");
});
