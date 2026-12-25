/*
 * Content-Security-Policy for the website's production build.
 *
 * GitHub Pages cannot send custom response headers, so the policy is delivered
 * as a <meta> element (security/vite-plugin-pages.js). Browsers ignore
 * `frame-ancestors`, `report-uri` and `sandbox` in a <meta> policy, so those
 * are deliberately not listed here.
 *
 * If the site needs another script, font, image, embed or API, add its origin
 * to the matching directive below, or the browser will block it.
 */

/**
 * @param {string} [apiUrl]  the build's VITE_LIBRARY_API_URL ("" = no API)
 */
export function cspDirectives(apiUrl = "") {
  return {
    "default-src": ["'none'"],
    "script-src": ["'self'"],
    "worker-src": ["'self'"], // pdf.js worker
    "style-src": ["'self'"],
    // data: = the small arrow icons in the style sheets; ytimg.com = video thumbnails (admin).
    "img-src": ["'self'", "data:", "https://*.ytimg.com"],
    "font-src": ["'self'"],
    // The Library API: content, admin requests and uploaded PDFs (read by pdf.js).
    "connect-src": ["'self'", ...apiOrigin(apiUrl)],
    "frame-src": ["https://www.youtube-nocookie.com"], // the video player
    "base-uri": ["'none'"],
    "form-action": ["'none'"],
  };
}

/** The API's origin; throws (failing the build) for anything that is not an http(s) address. */
function apiOrigin(apiUrl) {
  const value = String(apiUrl ?? "").trim();
  if (value === "") return [];
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("VITE_LIBRARY_API_URL must be an http(s) address.");
  return [url.origin];
}

export const serializeCsp = (directives) =>
  Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
