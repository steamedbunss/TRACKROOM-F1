// Core ESLint recommended rules for plain JavaScript
import js from "@eslint/js";

// Browser global names (window, document, etc.) so lint does not flag them as undefined
import globals from "globals";

// Enforces the Rules of Hooks (call hooks only at the top level of components)
import reactHooks from "eslint-plugin-react-hooks";

// Warns when a file exports values that break Vite Fast Refresh
import reactRefresh from "eslint-plugin-react-refresh";

// TypeScript-aware ESLint configs and parser
import tseslint from "typescript-eslint";

// Build the flat ESLint config array used by `npm run lint`
export default tseslint.config(
  // Skip generated build output so we only lint source
  { ignores: ["dist"] },

  {
    // Start from JS and TypeScript recommended rule sets
    extends: [js.configs.recommended, ...tseslint.configs.recommended],

    // Only lint TypeScript and TSX app files
    files: ["**/*.{ts,tsx}"],

    languageOptions: {
      // Modern syntax support
      ecmaVersion: 2022,

      // Treat code as running in a browser
      globals: globals.browser,
    },

    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },

    rules: {
      // Apply the official React Hooks recommended rules
      ...reactHooks.configs.recommended.rules,

      // Fast Refresh works best when files mainly export components;
      // allowConstantExport lets shared constants live in the same file
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
);
