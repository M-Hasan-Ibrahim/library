/*
 * Fails the build if the deploy folder contains anything that is not a normal
 * website file. Everything in `public/` is copied and published as is, so one
 * stray .env, backup or source map there would become public.
 *
 * Usage: node security/check-artifact.js [folder]
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ALLOWED_FILES = new Set([".nojekyll", "CNAME", "robots.txt", "sitemap.xml", ".well-known/security.txt"]);
// No .pdf: documents are served by the API (only while published), and the
// sample PDFs in test/fixtures/ must never reach the site.
const ALLOWED_EXTENSIONS = new Set([
  ".html", ".js", ".mjs", ".css", ".wasm",
  ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".avif", ".ico",
  ".woff", ".woff2",
]);
const TEXT_EXTENSIONS = new Set([".html", ".js", ".mjs", ".css", ".svg"]);
// Source map files are refused by extension. This catches maps embedded in a
// script, which would publish the original source too.
const INLINE_SOURCE_MAP = /[#@]\s*sourceMappingURL=data:/;

export function isAllowedPath(relativePath) {
  if (ALLOWED_FILES.has(relativePath)) return true;
  if (relativePath.split("/").some((part) => part.startsWith("."))) return false;
  return ALLOWED_EXTENSIONS.has(path.posix.extname(relativePath).toLowerCase());
}

export const hasInlineSourceMap = (text) => INLINE_SOURCE_MAP.test(text);

export function findProblems(folder) {
  const problems = [];
  const entries = readdirSync(folder, { recursive: true, withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    const fullPath = path.join(entry.parentPath, entry.name);
    const relativePath = path.relative(folder, fullPath).split(path.sep).join("/");

    if (!entry.isFile()) {
      problems.push(`${relativePath}: not a regular file`);
    } else if (!isAllowedPath(relativePath)) {
      problems.push(`${relativePath}: file type is not on the publish allowlist`);
    } else if (
      TEXT_EXTENSIONS.has(path.extname(relativePath).toLowerCase()) &&
      hasInlineSourceMap(readFileSync(fullPath, "utf8"))
    ) {
      problems.push(`${relativePath}: contains an embedded source map`);
    }
  }

  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = path.resolve(process.argv[2] ?? "dist");
  const problems = findProblems(folder);
  if (problems.length > 0) {
    console.error(`Refusing to publish ${folder}:\n- ${problems.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    console.log(`Deploy folder is clean: ${folder}`);
  }
}
