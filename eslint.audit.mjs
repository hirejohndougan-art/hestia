import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
  {
    files: ["src/HestiaApp.jsx"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node, React: "readonly" },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "no-undef": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "use-isnan": "error",
      "valid-typeof": "error",
      "no-fallthrough": "error",
      "array-callback-return": "error",
      "no-dupe-args": "error",
      "no-self-assign": "error",
      "no-unsafe-negation": "error",
      "no-sparse-arrays": "error",
      "no-cond-assign": "error",
      "react-hooks/rules-of-hooks": "error",
    },
  },
];
