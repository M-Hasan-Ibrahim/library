import { expect, test as base } from "@playwright/test";

export const API = `http://127.0.0.1:${process.env.API_PORT ?? 4291}`;

/*
 * Every test using this `page` also fails on browser errors, CSP violations,
 * failed requests and 4xx/5xx responses. A test that provokes an error on
 * purpose lists the expected text in `allowedProblems`. YouTube is answered
 * locally, so no outside service is contacted.
 */
export const test = base.extend({
  allowedProblems: [[], { option: true }],
  page: async ({ page, allowedProblems }, use) => {
    const problems = [];
    page.on("console", (message) => {
      if (message.type() === "error" || /Content.Security.Policy/i.test(message.text())) problems.push(`console: ${message.text()}`);
    });
    page.on("pageerror", (error) => {
      // A layout notice (resizing continues in the next frame), not a fault; WebKit reports it as an error.
      if (/^ResizeObserver loop/.test(error.message)) return;
      problems.push(`exception: ${error.message}`);
    });
    page.on("requestfailed", (request) => {
      // Leaving a page or closing a panel cancels its pending downloads.
      if (/ABORTED|cancelled/i.test(request.failure()?.errorText ?? "")) return;
      problems.push(`request failed: ${request.url()} ${request.failure()?.errorText}`);
    });
    page.on("response", (response) => {
      if (response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`);
    });
    await page.route("https://www.youtube-nocookie.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<!doctype html><title>player</title><p>Test player</p>" }),
    );
    await page.route("https://i.ytimg.com/**", (route) =>
      route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="36"/>' }),
    );

    await use(page);

    const unexpected = problems.filter((problem) => !allowedProblems.some((allowed) => problem.includes(allowed)));
    expect(unexpected, "unexpected browser errors").toEqual([]);
  },
});

export { expect };
