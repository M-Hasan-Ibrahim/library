/*
 * Local Library API for the browser tests. It runs the REAL Worker code
 * (worker/src) on an in-memory database and file store, behind a small
 * stand-in for Cloudflare Access: a session cookie, a redirect to a login page
 * that signs in at once, a logout page, and a signed token (test key) that the
 * Worker verifies exactly as in production. YouTube answers are made up here;
 * no outside service is ever contacted.
 *
 * Usage: node test/support/api-server.mjs  (env: API_PORT, SITE_PORT)
 */
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import worker from "../../worker/src/index.js";
import { ADMIN, AUD, CERTS_URL, createSigningKey, signToken, TEAM, validClaims } from "../../worker/test/helpers.mjs";
import { MemoryR2 } from "../../worker/test/support/memoryR2.mjs";
import { createTestDb } from "../../worker/test/support/sqliteD1.mjs";

const PORT = Number(process.env.API_PORT ?? 4291);
const SELF = `http://127.0.0.1:${PORT}`;
const SITE = `http://127.0.0.1:${process.env.SITE_PORT ?? 4290}`;

const key = await createSigningKey("e2e-kid");
globalThis.fetch = async (url) => {
  const address = new URL(String(url));
  if (address.href === CERTS_URL) return Response.json({ keys: [key.jwk] });
  if (address.href.startsWith("https://www.youtube.com/oembed")) {
    const id = new URL(address.searchParams.get("url")).searchParams.get("v");
    return Response.json({ title: `Video ${id}`, author_name: "Test channel", author_url: "https://www.youtube.com/@test", thumbnail_url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` });
  }
  throw new Error(`blocked outgoing request to ${address.origin}`);
};

const env = {
  DB: createTestDb(),
  FILES: new MemoryR2(),
  ALLOWED_ORIGINS: SITE,
  SITE_URL: `${SITE}/`,
  PUBLIC_API_URL: SELF,
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
  ADMIN_EMAIL: ADMIN,
};
const sessions = new Set();
const COOKIE = "CF_Authorization";
const cookie = (value, extra = "") => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax${extra}`;
const sessionOf = (request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(request.headers.cookie ?? "")?.[1];

async function answer(request, response) {
  const url = new URL(request.url, SELF);

  if (url.pathname === "/__access/login") {
    const id = randomBytes(24).toString("base64url");
    sessions.add(id);
    const back = new URL(url.searchParams.get("back") ?? "/api/admin/login", SELF);
    if (back.origin !== SELF) return response.writeHead(400).end();
    return response.writeHead(302, { Location: back.href, "Set-Cookie": cookie(id) }).end();
  }
  if (url.pathname === "/cdn-cgi/access/logout") {
    sessions.delete(sessionOf(request));
    return response.writeHead(200, { "Content-Type": "text/html", "Set-Cookie": cookie("", "; Max-Age=0") }).end("<!doctype html><link rel=icon href=data:,><p>You have been logged out.</p>");
  }

  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) headers.set(name, String(value));
  headers.delete("Cf-Access-Jwt-Assertion"); // only Access itself may set it
  if (url.pathname.startsWith("/api/admin/") && request.method !== "OPTIONS") {
    if (!sessions.has(sessionOf(request))) {
      const cors = request.headers.origin === SITE ? { "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Credentials": "true" } : {};
      return response.writeHead(302, { Location: `${SELF}/__access/login?back=${encodeURIComponent(request.url)}`, ...cors }).end();
    }
    headers.set("Cf-Access-Jwt-Assertion", await signToken(validClaims(), key));
  }

  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const hasBody = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  const result = await worker.fetch(new Request(url, { method: request.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined }), env);
  response.writeHead(result.status, Object.fromEntries(result.headers));
  response.end(Buffer.from(await result.arrayBuffer()));
}

createServer((request, response) => {
  answer(request, response).catch((error) => {
    console.error("api-server:", error);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  });
}).listen(PORT, "127.0.0.1", () => console.log(`Library API (test) on ${SELF}`));
