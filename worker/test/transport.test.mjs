// Transport rules on every response of the API Worker: HTTPS only, HSTS, and
// headers that keep other sites from embedding or framing the answers.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { clearSigningKeyCache } from "../src/access.js";
import { cleanFileName } from "../src/files.js";
import worker from "../src/index.js";
import { AUD, ADMIN, CERTS_URL, createSigningKey, signToken, SITE, TEAM, validClaims } from "./helpers.mjs";
import { MemoryR2 } from "./support/memoryR2.mjs";
import { createTestDb } from "./support/sqliteD1.mjs";

const HOST = "api.library.mh-ibrahim.com";
const trusted = await createSigningKey("trusted-kid");
const realFetch = globalThis.fetch;
let env;

beforeEach(() => {
  clearSigningKeyCache();
  env = { ALLOWED_ORIGINS: SITE, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ADMIN_EMAIL: ADMIN, SITE_URL: `${SITE}/`, PUBLIC_API_URL: `https://${HOST}`, DB: createTestDb(), FILES: new MemoryR2() };
  globalThis.fetch = async (url) => {
    if (String(url) === CERTS_URL) return new Response(JSON.stringify({ keys: [trusted.jwk] }));
    throw new Error(`unexpected request to ${url}`);
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const send = (url, init) => worker.fetch(new Request(url, init), env);
const adminHeaders = async () => ({ "Cf-Access-Jwt-Assertion": await signToken(validClaims(), trusted), Origin: SITE });

describe("plain HTTP", () => {
  test("reads are redirected to the same address over HTTPS, without any content", async () => {
    for (const path of ["/api/library", "/api/items/fermi-problems?x=1", "/files/none", "/api/admin/session", "/api/integrations/drafts", "/"]) {
      const response = await send(`http://${HOST}${path}`);
      assert.equal(response.status, 308, path);
      assert.equal(response.headers.get("location"), `https://${HOST}${path}`);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(await response.text(), "");
    }
  });

  test("writes are refused, even with valid credentials, and change nothing", async () => {
    const count = () => env.DB.raw.prepare("SELECT count(*) AS n FROM items").get().n;
    const before = count();
    const body = JSON.stringify({ type: "link", categoryId: "cat_other", language: "en", title: "T", url: "https://example.com" });
    const headers = { ...(await adminHeaders()), "Content-Type": "application/json" };
    const refused = await send(`http://${HOST}/api/admin/items`, { method: "POST", headers, body });
    assert.equal(refused.status, 403);
    assert.equal((await refused.json()).code, "https_required");
    assert.equal(count(), before);

    // The same request over HTTPS is accepted, so only the transport was wrong.
    assert.equal((await send(`https://${HOST}/api/admin/items`, { method: "POST", headers, body })).status, 201);
  });

  test("the integration route never looks at a token sent unencrypted", async () => {
    let looked = false;
    Object.defineProperty(env, "INTEGRATION_TOKEN_SHA256", { get: () => { looked = true; return "a".repeat(64); } });
    const response = await send(`http://${HOST}/api/integrations/drafts`, { method: "POST", headers: { Authorization: `Bearer lib_int_${"A".repeat(43)}` }, body: "{}" });
    assert.equal(response.status, 403);
    assert.equal(looked, false);
  });

  test("a local API configured with an http address still works over HTTP", async () => {
    env.PUBLIC_API_URL = "http://127.0.0.1:8787";
    assert.equal((await send("http://127.0.0.1:8787/api/library")).status, 200);
  });
});

describe("headers on every response", () => {
  test("HSTS, nosniff and same-site embedding, whatever the route or status", async () => {
    const admin = await adminHeaders();
    for (const [url, init, status] of [
      [`https://${HOST}/api/library`, {}, 200],
      [`https://${HOST}/nope`, {}, 404],
      [`https://${HOST}/api/library`, { method: "DELETE" }, 405],
      [`https://${HOST}/api/library`, { method: "OPTIONS", headers: { Origin: SITE } }, 204],
      [`https://${HOST}/files/none`, {}, 404],
      [`https://${HOST}/api/admin/session`, {}, 401],
      [`https://${HOST}/api/admin/session`, { headers: admin }, 200],
      [`https://${HOST}/api/admin/login`, { headers: admin }, 302],
      [`https://${HOST}/api/integrations/drafts`, { method: "POST" }, 503],
      [`http://${HOST}/api/library`, {}, 308],
    ]) {
      const response = await send(url, init);
      const label = `${init.method ?? "GET"} ${url}`;
      assert.equal(response.status, status, label);
      assert.equal(response.headers.get("strict-transport-security"), "max-age=31536000", label);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff", label);
      assert.equal(response.headers.get("cross-origin-resource-policy"), "same-site", label);
    }
  });

  test("JSON answers cannot load anything or be framed", async () => {
    const response = await send(`https://${HOST}/api/library`);
    assert.equal(response.headers.get("content-security-policy"), "default-src 'none'; frame-ancestors 'none'");
  });

  test("an uploaded PDF keeps its own headers, range answers and 304", async () => {
    const bytes = new TextEncoder().encode(`%PDF-1.7\n${" ".repeat(500)}\n%%EOF\n`);
    const admin = await adminHeaders();
    const upload = await send(`https://${HOST}/api/admin/files`, { method: "POST", headers: { ...admin, "Content-Type": "application/pdf", "Content-Length": String(bytes.length), "X-File-Name": "a.pdf" }, body: bytes });
    assert.equal(upload.status, 201);
    const address = `https://${HOST}/api/admin/files/${(await upload.json()).file.key}`;

    const whole = await send(address, { headers: admin });
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get("content-type"), "application/pdf");
    assert.equal(whole.headers.get("content-security-policy"), null); // would break some built-in PDF viewers
    assert.equal(whole.headers.get("strict-transport-security"), "max-age=31536000");
    assert.deepEqual(new Uint8Array(await whole.arrayBuffer()), bytes);

    const part = await send(address, { headers: { ...admin, Range: "bytes=0-7" } });
    assert.equal(part.status, 206);
    assert.equal(await part.text(), "%PDF-1.7");
    const cached = await send(address, { headers: { ...admin, "If-None-Match": whole.headers.get("etag") } });
    assert.equal(cached.status, 304);
  });
});

test("a long file name cut inside an emoji can still be sent as a header", () => {
  const name = cleanFileName(encodeURIComponent(`${"a".repeat(199)}\u{1F600}.pdf`));
  assert.ok(name.isWellFormed());
  assert.doesNotThrow(() => encodeURIComponent(name));
});
