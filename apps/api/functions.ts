import { app, type HttpRequest, type HttpResponseInit } from "@azure/functions";
import { createApp } from "./app.js";
import { openSql } from "./sql.js";

let server: ReturnType<typeof createApp> | undefined;
export async function handle(req: HttpRequest): Promise<HttpResponseInit> {
  const { ORIGIN, SQL_HOST, SQL_TENANT, SQL_DATABASE, SQL_USER, SQL_PASSWORD } =
    process.env;
  if (
    !ORIGIN?.startsWith("https://") ||
    !SQL_HOST ||
    !SQL_TENANT ||
    !SQL_DATABASE ||
    !SQL_USER ||
    !SQL_PASSWORD
  )
    return {
      status: 503,
      jsonBody: { message: "Online features unavailable." },
    };
  server ??= createApp(
    openSql({
      server: SQL_HOST,
      database: SQL_DATABASE,
      authentication: {
        type: "azure-active-directory-service-principal-secret",
        options: {
          tenantId: SQL_TENANT,
          clientId: SQL_USER,
          clientSecret: SQL_PASSWORD,
        },
      },
    }),
    new URL(ORIGIN),
    "",
  );
  return dispatch(req, await server);
}
export async function dispatch(
  req: HttpRequest,
  api: Awaited<ReturnType<typeof createApp>>,
): Promise<HttpResponseInit> {
  if (req.method !== "GET" && req.method !== "POST") return { status: 405 };
  const url = new URL(req.url);
  const headers: Record<string, string> = {};
  for (const name of ["cookie", "origin", "content-type", "x-forwarded-for"]) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }
  const payload =
    req.method === "GET" ? undefined : Buffer.from(await req.arrayBuffer());
  if (payload && payload.length > 2 * 1024 * 1024) return { status: 413 };
  const response = await api.inject({
    method: req.method === "GET" ? "GET" : "POST",
    url: url.pathname + url.search,
    headers,
    payload,
  });
  const outgoing: Record<string, string> = {};
  for (const [name, value] of Object.entries(response.headers)) {
    if (
      ![
        "set-cookie",
        "content-length",
        "connection",
        "date",
        "transfer-encoding",
      ].includes(name) &&
      value !== undefined
    )
      outgoing[name] = String(value);
  }
  return {
    status: response.statusCode,
    headers: outgoing,
    body: response.body,
    cookies: response.cookies.map((c) => ({
      name: c.name,
      value: c.value,
      path: c.path,
      secure: true,
      httpOnly: true,
      sameSite: "Strict",
      maxAge: c.maxAge,
      expires: c.expires,
    })),
  };
}
app.http("orbital", {
  methods: ["GET", "POST"],
  route: "{*path}",
  authLevel: "anonymous",
  handler: handle,
});
