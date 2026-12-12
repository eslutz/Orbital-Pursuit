import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { HttpRequest } = createRequire(
  new URL("../dist/api/index.mjs", import.meta.url),
)("@azure/functions");
import { handle } from "../dist/api/index.mjs";
Object.assign(process.env, {
  NODE_ENV: "production",
  ORIGIN: "https://example.invalid",
  SQL_TENANT: "dummy",
  SQL_HOST: "unreachable.invalid",
  SQL_DATABASE: "test",
  SQL_USER: "dummy",
  SQL_PASSWORD: "dummy",
});
for (const [path, status, body] of [
  ["health", 200, { ok: true }],
  ["me", 200, null],
  ["runs/start", 403],
]) {
  const response = await handle(
    new HttpRequest({
      method: body === undefined ? "POST" : "GET",
      url: "https://example.invalid/api/" + path,
    }),
  );
  assert.equal(response.status, status);
  assert.equal(response.headers["cache-control"], "no-store");
  if (body !== undefined) assert.deepEqual(JSON.parse(response.body), body);
}
