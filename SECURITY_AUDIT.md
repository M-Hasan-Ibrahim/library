# Security audit

Audit date: 25 December 2026. Audited commit: `005e3a3`.

This is a summary of the changes made in the repository. No critical problem or leaked secret was found. Hosting and account settings are outside the scope of this file. No audit can guarantee that a site has no vulnerabilities.

## Architecture

A React single-page app on GitHub Pages reads its content from an API (Cloudflare Worker, D1 database, R2 file store). One owner edits through the site; Cloudflare Access protects every admin route, and the Worker verifies Access's signed token itself. A separate Worker lets Claude create private drafts through OAuth. It cannot publish, edit, delete or read anything.

Reviewed without findings: admin access control, cross-origin rules, request forgery protection, SQL parameters, upload checks, public file rules, draft privacy, the OAuth flow, rate limits and error messages.

## Findings addressed

| # | Finding | Severity | Fix | Checked by |
|---|---|---|---|---|
| 1 | The website had no Content-Security-Policy | Medium | Strict policy added at build time: own scripts and styles only, data only from the Library API, frames only from YouTube's no-cookie player | Seven injection attempts are blocked in 3 browser engines; all seven succeed without the policy |
| 2 | HTTPS was left to the hosting settings | Medium | The website moves to HTTPS by itself; the API redirects reads and refuses everything else over plain HTTP; both Workers send HSTS | Worker and unit tests |
| 3 | Every deploy job had publishing rights | Medium | Only the deploy job has them, and it runs no npm code | zizmor |
| 4 | Outdated libraries and build tools | Low here (advisories: up to Critical) | Updated; the affected ones were development tools that never reach visitors | npm audit, OSV-Scanner |
| 5 | GitHub Actions used movable tags | Low | Pinned to commit hashes | Semgrep, zizmor |
| 6 | Little control over what gets published | Low | Allowlist of file types, and checks on the exact files before each deploy; a missing API address stops the deploy | Site tests |
| 7 | Packages could run install scripts, and brand-new versions were accepted | Low | Both blocked in `.npmrc`; Dependabot waits 7 days too | Configuration |
| 8 | An emoji cut in half in a long file name made that PDF fail to open | Low | Names are repaired when saved | Worker test |
| 9 | Admin thumbnail addresses were checked loosely | Informational | Only real `ytimg.com` hosts are accepted | Worker tests |
| 10 | The consent page allowed any inline style | Informational | A one-time nonce for its own style | MCP tests |
| 11 | No CI | Informational | Tests, browsers, scanners and Dependabot; `main` is published only if they pass | This pull request |

No way to inject code was found in the original site: text is never rendered as HTML. The policy limits the damage if one appears later.

One visible change: a PDF hosted on another site can be linked to but not previewed. Uploaded PDFs work as before.

## Where things are

| File | Purpose |
|---|---|
| `security/csp.js` | The policy. Add an origin here before using any external resource. |
| `security/vite-plugin-pages.js` | Adds the policy to the production build and writes `404.html` and `.nojekyll`. Dev mode is unchanged. |
| `security/check-artifact.js` | Refuses to publish unexpected file types. |
| `src/admin/editorBase.css`, `src/admin/useBlockOutlines.js` | The editor's styles, moved out of inline code so the policy can stay strict. A test reports when TipTap changes them. |
| `src/lib/requireHttps.js`, `worker/src/http.js`, `mcp/src/index.js` | HTTPS. |
| `.github/`, `.npmrc`, `.gitleaks.toml` | CI, deploy, Dependabot, package rules, scanner exceptions. |
| `test/`, `worker/test/`, `mcp/test/` | Tests. The browser tests run the real API code on a local database. |

## Test results

| Check | Before | After |
|---|---|---|
| Worker, editor and MCP tests | 318 passed | 328 passed |
| Policy, publish and HTTPS tests | none existed | 12 passed |
| Built-site tests | none existed | 10 passed |
| Browser tests: Chromium desktop and mobile, Firefox, mobile WebKit | none in the repository | 63 passed, 1 skipped (Firefox cannot simulate that paste) |
| npm audit | 3 packages, 2 critical | 0 |
| OSV-Scanner | 5 advisories | 0 |
| Gitleaks (whole history) | 2 false alarms (public identifiers) | 0 |
| Semgrep | 5 | 0 |
| zizmor (medium and above) | 8 | 0 |

How to run the checks: see "Tests and security" in the README. Scanner commands and versions are in `.github/workflows/ci.yml`.

## Deploy and roll back

A pull request runs every check without deploying. Merging to `main` publishes the website if they pass. The Workers are deployed separately, by hand. To roll back, see "Recovery" in the README.
