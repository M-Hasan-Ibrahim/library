/**
 * The address to move to when the page was opened over plain HTTP, else null.
 * Local addresses (development, tests) stay on HTTP. The host should redirect
 * by itself; this covers visitors it lets through.
 */
export function httpsAddress(href) {
  const url = new URL(href);
  if (url.protocol !== "http:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return null;
  url.protocol = "https:";
  return url.href;
}

if (typeof window !== "undefined") {
  const secure = httpsAddress(window.location.href);
  if (secure) window.location.replace(secure);
}
