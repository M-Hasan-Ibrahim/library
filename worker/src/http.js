/**
 * Response helpers shared by the public API (index.js) and the admin API
 * (admin.js), so both send the same security headers.
 */

const BASE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  // An answer opened as a page may load nothing and cannot be framed.
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

/** On every response of this Worker, uploaded files and redirects included (index.js). */
const TRANSPORT_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000", // this host only (no includeSubDomains)
  "X-Content-Type-Options": "nosniff",
  // Pages on unrelated sites cannot embed the answers. The website is same-site.
  "Cross-Origin-Resource-Policy": "same-site",
};

export function withTransportHeaders(response) {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(TRANSPORT_HEADERS)) secured.headers.set(name, value);
  return secured;
}

/**
 * The answer to a plain-HTTP request, or null when it may continue. Reads are
 * redirected; anything else is refused, so a client that would send a token or
 * content unencrypted fails instead of appearing to work. Only applies when
 * the API's configured address (PUBLIC_API_URL) is https, so local development
 * over HTTP still works.
 */
export function plainHttpAnswer(request, env) {
  const url = new URL(request.url);
  if (url.protocol !== "http:" || !/^https:/i.test(String(env.PUBLIC_API_URL ?? "").trim())) return null;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json(request, 403, { error: "HTTPS is required", code: "https_required" }, { "Cache-Control": "no-store" });
  }
  url.protocol = "https:";
  return new Response(null, { status: 308, headers: { Location: url.href, "Cache-Control": "no-store" } });
}

/** Origins listed in the ALLOWED_ORIGINS variable (comma-separated). */
export function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/** The request's Origin when it is allowed, otherwise null. */
export function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  return origin && allowedOrigins(env).includes(origin) ? origin : null;
}

/** JSON response (empty body for HEAD). */
export function json(request, status, data, headers) {
  const body = request.method === "HEAD" ? null : JSON.stringify(data);
  return new Response(body, { status, headers: { ...BASE_HEADERS, ...headers } });
}
