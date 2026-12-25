/* Builds the site for the browser tests: same production build, but reading the local test API. */
import { build } from "vite";

process.env.VITE_LIBRARY_API_URL = `http://127.0.0.1:${process.env.API_PORT ?? 4291}`;
process.env.LIBRARY_TEST_FIXTURES = "1"; // the sample PDFs, never part of a published build
await build({ build: { outDir: "dist-e2e", emptyOutDir: true }, logLevel: "warn" });
