/*
 * Local stand-in for GitHub Pages. `vite preview` answers every unknown path
 * with index.html and HTTP 200, which hides status-code bugs. This server
 * copies what was observed on the live site: unknown paths get 404.html with
 * HTTP 404, /name serves name.html, folders redirect to a trailing slash and
 * are never listed.
 *
 * Usage: node test/support/pages-server.mjs  (env: DIST_DIR, PORT)
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
};

const statOrNull = (file) => stat(file).catch(() => null);

export function createPagesServer(root) {
  const base = path.resolve(root);

  const send = async (request, response, status, file) => {
    const { size } = await stat(file);
    const headers = {
      "Content-Type": CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream",
      "Accept-Ranges": "bytes",
    };
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
    if (status === 200 && range && Number(range[1]) < size) {
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      response.writeHead(206, {
        ...headers,
        "Content-Length": end - start + 1,
        "Content-Range": `bytes ${start}-${end}/${size}`,
      });
      if (request.method === "HEAD") return response.end();
      return createReadStream(file, { start, end }).pipe(response);
    }
    response.writeHead(status, { ...headers, "Content-Length": size });
    if (request.method === "HEAD") return response.end();
    return createReadStream(file).pipe(response);
  };

  return createServer(async (request, response) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405).end();
        return;
      }

      const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      const target = path.join(base, pathname);
      if (target !== base && !target.startsWith(base + path.sep)) {
        response.writeHead(400).end();
        return;
      }

      const info = await statOrNull(target);
      if (info?.isDirectory()) {
        if (!pathname.endsWith("/")) {
          response.writeHead(301, { Location: `${pathname}/` }).end();
          return;
        }
        const index = path.join(target, "index.html");
        if (await statOrNull(index)) return void (await send(request, response, 200, index));
      } else if (info?.isFile()) {
        return void (await send(request, response, 200, target));
      } else if ((await statOrNull(`${target}.html`))?.isFile()) {
        return void (await send(request, response, 200, `${target}.html`));
      }

      await send(request, response, 404, path.join(base, "404.html"));
    } catch {
      if (!response.headersSent) response.writeHead(400);
      response.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 4180);
  createPagesServer(process.env.DIST_DIR ?? "dist").listen(port, "127.0.0.1", () => {
    console.log(`Serving on http://127.0.0.1:${port}`);
  });
}
