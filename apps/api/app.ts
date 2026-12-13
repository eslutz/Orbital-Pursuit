import Fastify from "fastify";
import cookie from "@fastify/cookie";
import limiter from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { authRoutes } from "./auth.js";
import { ApiFailure, body, requireValue, session } from "./common.js";
import { cleanup, migrateLocal, type Database } from "./database.js";
import { profile } from "./profile.js";
import { roomRoutes } from "./rooms.js";
import { runRoutes } from "./runs.js";

export async function createApp(
  db: Database,
  origin: URL,
  webRoot = resolve("dist/web"),
) {
  const prod =
    process.env.NODE_ENV === "production" || !!process.env.WEBSITE_SITE_NAME;
  if (prod && (origin.protocol !== "https:" || !process.env.ORIGIN))
    throw new Error("Configure ORIGIN with the public HTTPS origin");
  const app = Fastify({
    bodyLimit: 64 * 1024,
    trustProxy: prod ? (_address: string, hop: number) => hop === 0 : false,
    logger: false,
  });
  if (!db.azure) {
    await migrateLocal(db);
    await cleanup(db);
  }
  // Only piggyback maintenance on active writes, never wake SQL on a timer.
  let nextCleanup = 0;
  app.addHook("onSend", async (req, reply, payload) => {
    if (
      req.method === "POST" &&
      reply.statusCode < 300 &&
      db.azure &&
      Date.now() >= nextCleanup
    ) {
      nextCleanup = Date.now() + 3600000;
      await cleanup(db).catch(() =>
        console.error("Expired record cleanup failed"),
      );
    }
    return payload;
  });
  app.addHook("onClose", async () => db.close());
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof ApiFailure)
      return reply.code(error.status).send({ message: error.message });
    const { code, statusCode } = error as {
      code?: string;
      statusCode?: number;
    };
    if (
      code === "23505" ||
      [2601, 2627].includes((error as { number: number }).number)
    )
      return reply.code(409).send({ message: "That record already exists." });
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({
        message:
          statusCode === 429
            ? "Too many requests. Try again shortly."
            : "Invalid request.",
      });
    }
    console.error("API failure", code || "unexpected error");
    return reply.code(500).send({ message: "Service unavailable." });
  });
  await app.register(cookie);
  await app.register(limiter, {
    max: 240,
    timeWindow: "1 minute",
    allowList: (req) => !req.url.startsWith("/api/"),
  });
  app.addHook("onRequest", async (req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' blob:; media-src 'self'; frame-ancestors 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
    );
    if (prod) reply.header("Strict-Transport-Security", "max-age=31536000");
    if (req.url.startsWith("/api/")) reply.header("Cache-Control", "no-store");
    if (req.method === "POST") {
      requireValue(
        req.headers.origin === origin.origin,
        "Unexpected app origin.",
        403,
      );
      requireValue(
        req.headers["content-type"]?.split(";")[0] === "application/json",
        "JSON required.",
        415,
      );
    }
  });
  app.get("/api/health", { config: { rateLimit: false } }, async () => {
    return { ok: true };
  });
  app.get("/api/me", async (req) => {
    const player = await session(req, db.rows, false);
    return player ? profile(db.rows, player) : null;
  });
  app.post("/api/preferences", async (req) => {
    const player = await session(req, db.rows);
    const { preferences } = body(req);
    requireValue(
      preferences &&
        typeof preferences === "object" &&
        !Array.isArray(preferences),
    );
    const encoded = JSON.stringify(preferences);
    requireValue(encoded.length <= 8192, "Preference data too large.");
    await db.rows(`UPDATE orbital.players SET preferences=$1 WHERE id=$2`, [
      encoded,
      player,
    ]);
    return { ok: true };
  });
  authRoutes(app, db, origin);
  roomRoutes(app, db);
  runRoutes(app, db);
  if (webRoot && existsSync(resolve(webRoot, "index.html"))) {
    await app.register(fastifyStatic, { root: webRoot, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (
        req.method === "GET" &&
        !req.url.startsWith("/api/") &&
        req.headers.accept?.includes("text/html")
      )
        return reply.sendFile("index.html");
      return reply.code(404).send({ message: "Not found" });
    });
  }
  return app;
}
