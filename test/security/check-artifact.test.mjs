import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { findProblems, hasInlineSourceMap, isAllowedPath } from "../../security/check-artifact.js";

test("normal website files may be published", () => {
  for (const file of ["index.html", "404.html", "CNAME", ".nojekyll", "favicon.svg", "assets/index-abc.js", "assets/pdf.worker-abc.mjs", "assets/a.css", "assets/a.woff2"]) assert.ok(isAllowedPath(file), file);
});

test("secrets, backups, source maps, documents and hidden files may not", () => {
  for (const file of [
    ".env", ".dev.vars", "assets/.env.js", ".git/config", "backup.zip", "library.sqlite", "dump.sql", "assets/index.js.map",
    "items.json", "documents/sample.pdf", "notes.md", "key.pem", "nested/CNAME", "wrangler.jsonc", "src/App.jsx", "noextension",
  ]) assert.ok(!isAllowedPath(file), file);
});

test("embedded source maps are found", () => {
  assert.ok(hasInlineSourceMap("x\n//# sourceMappingURL=data:application/json;base64,e30="));
  assert.ok(!hasInlineSourceMap("const text = 'no map';"));
});

test("a folder scan reports each problem, in subfolders too", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "library-artifact-"));
  try {
    mkdirSync(path.join(folder, "assets"));
    writeFileSync(path.join(folder, "index.html"), "<!doctype html>");
    assert.deepEqual(findProblems(folder), []);
    writeFileSync(path.join(folder, "assets", "data.json"), "{}");
    writeFileSync(path.join(folder, "assets", "a.js"), "//# sourceMappingURL=data:x");
    assert.equal(findProblems(folder).length, 2);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
