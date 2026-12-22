import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

/** @type {import('eslint').Linter.Config[]} */
const eslintConfig = [
  {
    ignores: [
      "dist/**",
      "dist-server/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
      "src/types/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "e2e/**/*.ts"],
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-hooks/set-state-in-effect": "error",
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-restricted-globals": [
        "error",
        {
          name: "localStorage",
          message:
            "Credentials live in HttpOnly cookies; browser storage is forbidden. Use server-side cookies or Zustand preferences.",
        },
        {
          name: "sessionStorage",
          message:
            "Credentials live in HttpOnly cookies; browser storage is forbidden. Use server-side cookies or Zustand preferences.",
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "window",
          property: "localStorage",
          message: "Credentials live in HttpOnly cookies; browser storage is forbidden.",
        },
        {
          object: "window",
          property: "sessionStorage",
          message: "Credentials live in HttpOnly cookies; browser storage is forbidden.",
        },
        {
          object: "globalThis",
          property: "localStorage",
          message: "Credentials live in HttpOnly cookies; browser storage is forbidden.",
        },
        {
          object: "globalThis",
          property: "sessionStorage",
          message: "Credentials live in HttpOnly cookies; browser storage is forbidden.",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "AssignmentExpression[left.object.name='document'][left.property.name='cookie']",
          message: "Credentials live in HttpOnly cookies; document.cookie writes are forbidden.",
        },
        {
          selector: "JSXAttribute[name.name='to'] > Literal[value=/^\\//]",
          message:
            "Routes are locale-prefixed: build the path with localePath() instead of a literal path.",
        },
        {
          selector: "CallExpression[callee.name='navigate'] > Literal[value=/^\\//]",
          message:
            "Routes are locale-prefixed: build the path with localePath() instead of a literal path.",
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server", "@/server/*", "**/server/**", "./server/*", "../server/*"],
              message:
                "@/server/ is the Node BFF (cookies, proxy, CSP). Browser code must not import it.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/server/**/*.ts"],
    ignores: ["src/server/**/*.test.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "ImportDeclaration[source.value=/^(?!node:|\\.)/]",
          message:
            "The production image contains no node_modules: src/server may only import node:* builtins and relative server/lib modules.",
        },
        {
          selector: "ExportNamedDeclaration[source.value=/^(?!node:|\\.)/]",
          message:
            "The production image contains no node_modules: src/server may only export from node:* builtins and relative modules.",
        },
        {
          selector: "ExportAllDeclaration[source.value=/^(?!node:|\\.)/]",
          message:
            "The production image contains no node_modules: src/server may only export from node:* builtins and relative modules.",
        },
        {
          selector:
            "ImportDeclaration[source.value=/(^|\\/)(components|pages|stores|lib\\/(query|api|i18n))\\//]",
          message:
            "UI code does not run in the Node server; keep server imports to shared primitives.",
        },
      ],
    },
  },
  {
    files: [
      "src/components/ui/**/*.{ts,tsx}",
      "src/**/*.test.ts",
      "src/server/**/*.ts",
      "src/router.tsx",
    ],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  {
    files: ["scripts/**/*.mjs", "*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.node,
      },
    },
  },
];

export default eslintConfig;
