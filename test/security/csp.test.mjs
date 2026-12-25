import assert from "node:assert/strict";
import { test } from "node:test";
import { cspDirectives, serializeCsp } from "../../security/csp.js";
import { buildNotFoundPage, injectCsp } from "../../security/vite-plugin-pages.js";

const API = "https://api.example.com";

test("the policy never allows inline code, eval, wildcards or plain HTTP", () => {
  const policy = serializeCsp(cspDirectives(API));
  assert.doesNotMatch(policy, /unsafe-|http:|blob:|\s\*(\s|;|$)/);
  const { "script-src": script, "worker-src": worker, "style-src": style } = cspDirectives(API);
  for (const sources of [script, worker, style]) assert.deepEqual(sources, ["'self'"]);
});

test("everything not listed is refused", () => {
  const policy = cspDirectives(API);
  for (const name of ["default-src", "base-uri", "form-action"]) assert.deepEqual(policy[name], ["'none'"]);
});

test("data requests may go to the site and its API only", () => {
  assert.deepEqual(cspDirectives(`${API}/some/path/`)["connect-src"], ["'self'", API]);
  assert.deepEqual(cspDirectives("")["connect-src"], ["'self'"]);
  assert.deepEqual(cspDirectives(undefined)["connect-src"], ["'self'"]);
});

test("a wrong API address stops the build instead of weakening the policy", () => {
  for (const value of ["*", "api.example.com", "javascript:alert(1)", "data:text/plain,x", "ftp://example.com"]) assert.throws(() => cspDirectives(value), undefined, value);
  // Extra directives cannot be smuggled in: only the origin is used.
  assert.deepEqual(cspDirectives("https://api.example.com/; script-src *")["connect-src"], ["'self'", API]);
});

test("the policy is placed straight after the charset", () => {
  const html = injectCsp('<head><meta charset="UTF-8" /><script src="/a.js"></script></head>', "default-src 'none'");
  assert.match(html, /charset="UTF-8" \/>\s*<meta http-equiv="Content-Security-Policy" content="default-src 'none'" \/><script/);
  assert.throws(() => injectCsp("<head></head>", "x"));
});

test("404.html is the app, marked noindex", () => {
  assert.match(buildNotFoundPage("<head></head><body>app</body>"), /noindex.*<\/head><body>app/s);
  assert.throws(() => buildNotFoundPage("<body></body>"));
});
