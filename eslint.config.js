import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

// Unsafe ways to run code are errors everywhere.
const security = {
  "no-eval": "error",
  "no-implied-eval": "error",
  "no-new-func": "error",
  "no-script-url": "error",
};

export default [
  { ignores: ["**/dist/", "dist-e2e/", "**/node_modules/", "**/.wrangler/", "playwright-report/", "test-results/"] },
  js.configs.recommended,
  {
    rules: {
      ...security,
      // Validation patterns refuse control characters on purpose.
      "no-control-regex": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
      // Safe defaults set before a try block are intended.
      "no-useless-assignment": "off",
      "no-irregular-whitespace": ["error", { skipRegExps: true }],
    },
  },
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { "react-hooks": reactHooks },
    rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "warn" },
  },
  {
    files: ["worker/src/**/*.js", "mcp/src/**/*.js"],
    languageOptions: { globals: { ...globals.serviceworker, ...globals.browser } },
  },
  {
    files: ["*.config.js", "security/**/*.js", "**/tools/**/*.mjs", "**/test/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["**/test/**/*.mjs"],
    rules: { "no-script-url": "off" }, // unsafe addresses are test input
  },
  {
    // Callbacks passed to page.evaluate() run in the browser.
    files: ["test/e2e/**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
