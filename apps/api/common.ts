import { createHash, randomBytes } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { Rows } from "./database.js";

export class ApiFailure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function requireValue(
  value: unknown,
  message = "Invalid request.",
  status = 400,
): asserts value {
  if (!value) throw new ApiFailure(status, message);
}
export function body(req: FastifyRequest) {
  requireValue(
    req.body && typeof req.body === "object" && !Array.isArray(req.body),
  );
  return req.body as Record<string, unknown>;
}
export const uid = (value: unknown) => {
  requireValue(
    typeof value === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        value,
      ),
  );
  return value;
};
export const token = () => randomBytes(32).toString("base64url");
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const sessionHash = (req: FastifyRequest) =>
  hash(req.cookies.orbit || "");
export function session(req: FastifyRequest, rows: Rows): Promise<string>;
export function session(
  req: FastifyRequest,
  rows: Rows,
  required: false,
): Promise<string | undefined>;
export async function session(
  req: FastifyRequest,
  rows: Rows,
  required = true,
) {
  if (!req.cookies.orbit && !required) return undefined;
  const [row] = await rows<{ player: string }>(
    {
      local: `SELECT player FROM orbital.sessions WHERE hash=$1 AND expires>now()`,
      azure: `SELECT player FROM orbital.sessions WHERE hash=$1 AND expires>SYSUTCDATETIME()`,
    },
    [sessionHash(req)],
  );
  if (required) requireValue(row, "Please sign in to continue.", 401);
  return row?.player;
}
