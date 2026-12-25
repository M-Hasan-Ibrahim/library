import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cspDirectives, serializeCsp } from "./csp.js";

export const NOINDEX_TAG = '<meta name="robots" content="noindex" />';

/** Adds the CSP straight after the charset, before anything it must govern. */
export function injectCsp(html, policy) {
  const charset = /<meta\s+charset=[^>]*>/i;
  if (!charset.test(html)) {
    throw new Error("index.html needs a <meta charset> so the CSP can follow it.");
  }
  return html.replace(
    charset,
    (tag) => `${tag}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
  );
}

/**
 * The 404 page is the app itself, so mistyped links still open the site.
 * GitHub Pages always answers /404 and /404.html with HTTP 200, so the copy is
 * marked noindex to keep that duplicate of the home page out of search results.
 */
export function buildNotFoundPage(indexHtml) {
  if (!indexHtml.includes("</head>")) {
    throw new Error("index.html needs a </head> to build 404.html.");
  }
  return indexHtml.replace("</head>", `  ${NOINDEX_TAG}\n  </head>`);
}

/** Production build only: the dev server needs inline scripts for hot reload. */
export default function githubPages() {
  let outDir;
  let policy;

  return {
    name: "github-pages-hardening",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      policy = serializeCsp(cspDirectives(config.env.VITE_LIBRARY_API_URL));
    },
    transformIndexHtml: {
      order: "post",
      handler: (html) => injectCsp(html, policy),
    },
    async closeBundle() {
      const indexHtml = await readFile(path.join(outDir, "index.html"), "utf8");
      await writeFile(path.join(outDir, "404.html"), buildNotFoundPage(indexHtml));
      await writeFile(path.join(outDir, ".nojekyll"), "");
    },
  };
}
