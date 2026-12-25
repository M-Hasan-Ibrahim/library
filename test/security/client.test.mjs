import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { httpsAddress } from "../../src/lib/requireHttps.js";

test("pages opened over plain HTTP move to HTTPS, keeping the address", () => {
  assert.equal(httpsAddress("http://library.example.com/?a=1#/?item=x"), "https://library.example.com/?a=1#/?item=x");
  assert.equal(httpsAddress("https://library.example.com/"), null);
  for (const local of ["http://localhost:5173/", "http://127.0.0.1:4173/", "http://[::1]:4173/"]) assert.equal(httpsAddress(local), null, local);
  // Only exact local names stay on HTTP.
  assert.equal(httpsAddress("http://localhost.example.com/"), "https://localhost.example.com/");
});

test("editorBase.css still equals TipTap's own base styles", () => {
  // TipTap's inline <style> is blocked by the CSP, so the site ships a copy.
  // If this fails after an update, copy the new styles into src/admin/editorBase.css.
  const core = path.dirname(createRequire(import.meta.url).resolve("@tiptap/core"));
  const style = /style = `([^`]+)`/.exec(readFileSync(path.join(core, "index.js"), "utf8"));
  assert.ok(style, "TipTap's base styles were not found where they used to be");
  const normalise = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim();
  assert.equal(normalise(readFileSync("src/admin/editorBase.css", "utf8")), normalise(style[1]));
});
