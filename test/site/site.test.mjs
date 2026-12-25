/*
 * Checks the built `dist` folder through a server that behaves like GitHub
 * Pages. Run `npm run build` first, with the same VITE_LIBRARY_API_URL as here.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { request } from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { findProblems } from "../../security/check-artifact.js";
import { cspDirectives, serializeCsp } from "../../security/csp.js";
import { createPagesServer } from "../support/pages-server.mjs";

const dist = path.resolve(process.env.DIST_DIR ?? "dist");
const API = process.env.VITE_LIBRARY_API_URL ?? "";
let server;
let port;

before(async () => {
  server = createPagesServer(dist);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
});
after(() => server.close());

// http.request sends the path untouched; fetch() would normalise "../" away.
const get = (urlPath, method = "GET") =>
  new Promise((resolve, reject) => {
    request({ host: "127.0.0.1", port, path: urlPath, method }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString("utf8") }));
    })
      .on("error", reject)
      .end();
  });

const readDist = (file) => readFileSync(path.join(dist, file), "utf8");
const scripts = () => readdirSync(path.join(dist, "assets")).filter((file) => /\.m?js$/.test(file));

test("home page and every file it links to answer 200", async () => {
  assert.equal((await get("/")).status, 200);
  const links = [...readDist("index.html").matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(links.length >= 2);
  for (const link of links) assert.equal((await get(link)).status, 200, link);
});

test("the custom domain is kept", () => {
  assert.equal(readDist("CNAME").trim(), readFileSync("public/CNAME", "utf8").trim());
});

test("unknown addresses and folders answer 404 and are never listed", async () => {
  for (const url of ["/nope", "/admin", "/api/library", "/assets/", "/assets/nope.js"]) {
    const response = await get(url);
    assert.equal(response.status, 404, url);
    assert.doesNotMatch(response.body, /Index of/);
  }
});

test("sensitive paths and sample documents are not served", async () => {
  for (const url of [
    "/.env", "/.dev.vars", "/.git/config", "/package.json", "/wrangler.jsonc", "/mcp/wrangler.jsonc", "/vite.config.js", "/src/main.jsx",
    "/src/content/items.json", "/db/seed.sql", "/migrations/", "/worker/src/index.js", "/.github/workflows/deploy.yml",
    "/documents/writing-technical-specifications.pdf", "/documents/gradient-descent-lecture-notes.pdf",
  ]) assert.equal((await get(url)).status, 404, url);
});

test("path traversal does not escape the site folder", async () => {
  for (const url of ["/../package.json", "/..%2fpackage.json", "/assets/..%2f..%2fpackage.json", "/..%5cpackage.json", "/%"]) {
    const response = await get(url);
    assert.notEqual(response.status, 200, url);
    assert.doesNotMatch(response.body, /"devDependencies"/);
  }
});

test("deploy folder holds only publishable files", () => assert.deepEqual(findProblems(dist), []));

test("scripts hold no local paths, dev builds or secret-shaped values", () => {
  for (const file of scripts()) {
    const code = readDist(`assets/${file}`);
    assert.doesNotMatch(code, /[A-Z]:\\\\?Users|\/home\/runner|jsxDEV/, file);
    assert.doesNotMatch(code, /AKIA[0-9A-Z]{16}|AIza[\w-]{35}|gh[pousr]_\w{36}|sk-[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY/, file);
    assert.doesNotMatch(code, /ACCESS_AUD|ADMIN_EMAIL|YOUTUBE_API_KEY|cloudflareaccess\.com/, file);
  }
});

test("index and 404 pages carry the CSP before any script, and no inline code", () => {
  for (const file of ["index.html", "404.html"]) {
    const html = readDist(file);
    const cspAt = html.indexOf(`http-equiv="Content-Security-Policy" content="${serializeCsp(cspDirectives(API))}"`);
    assert.ok(cspAt > 0, `${file} has no CSP, or one for another API address`);
    assert.ok(cspAt < html.search(/<script|<link|<style/), `${file} loads something before the CSP`);
    assert.doesNotMatch(html, /<style|\sstyle=|\son\w+=|<script(?![^>]*\ssrc=)/, file);
  }
});

test("only the 404 page is marked noindex", () => {
  assert.match(readDist("404.html"), /<meta name="robots" content="noindex"/);
  assert.doesNotMatch(readDist("index.html"), /noindex/);
});

test("a build that reads the API contains no sample content", { skip: API === "" && "no API address" }, () => {
  const items = JSON.parse(readFileSync("src/content/items.json", "utf8"));
  const code = scripts().map((file) => readDist(`assets/${file}`)).join("\n");
  assert.ok(code.includes(new URL(API).origin));
  for (const item of items) assert.ok(!code.includes(item.slug), item.slug);
});
