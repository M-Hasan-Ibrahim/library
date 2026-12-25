// Security headers on every answer of the public MCP server.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { accessJwt, authorizeQuery, call, createEnv, installAccessKeys, pkce, registerClient, restoreFetch } from "./support/harness.mjs";

let env;
beforeEach(() => {
  installAccessKeys();
  env = createEnv();
});
afterEach(restoreFetch);

test("every answer asks browsers to stay on HTTPS and not to guess content types", async () => {
  for (const [path, options] of [
    ["/", {}],
    ["/nope", {}],
    ["/authorize", {}],
    ["/.well-known/oauth-protected-resource/mcp", {}],
    ["/.well-known/oauth-authorization-server", {}],
    ["/mcp", { method: "POST" }],
    ["/token", { method: "POST" }],
  ]) {
    const res = await call(env, path, options);
    assert.match(res.headers.get("strict-transport-security") ?? "", /^max-age=\d{8}$/, path);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff", path);
  }
});

test("the consent page allows only its own style, by a nonce that changes each time", async () => {
  const client = await registerClient(env);
  const nonces = new Set();
  for (let i = 0; i < 2; i += 1) {
    const res = await call(env, `/authorize${authorizeQuery(client.clientId, pkce().challenge)}`, { headers: { "Cf-Access-Jwt-Assertion": await accessJwt() } });
    assert.equal(res.status, 200);
    const csp = res.headers.get("content-security-policy");
    assert.match(csp, /default-src 'none'/);
    assert.doesNotMatch(csp, /unsafe-|script-src/);
    const nonce = /style-src 'nonce-([\w+/=-]{16,})'/.exec(csp)?.[1];
    assert.ok(nonce, csp);
    assert.ok(res.text.includes(`<style nonce="${nonce}">`));
    assert.doesNotMatch(res.text, /<script|\sstyle=/);
    nonces.add(nonce);
  }
  assert.equal(nonces.size, 2);
});
