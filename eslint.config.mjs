// Adapted from Ads-Agent-Simple eslint.config.mjs (v0.19.0). Import boundaries of AGENTS.md rule 7 /
// architecture.md §3: components never import server code (types only); worker-shared code never imports next/*;
// sharp only inside src/server/image/**.
import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

/** Code bundled into the worker / CLI (esbuild): no `next/*`. */
const WORKER_SHARED = [
  "src/server/jobs/**",
  "src/server/generation/**",
  "src/server/gateways/**",
  "src/server/image/**",
  "src/server/storage/**",
  "src/server/crypto/**",
  "src/server/db/**",
  "src/server/audit/activity.ts",
  "src/server/audit/redact.ts",
  "src/server/audit/safe-error.ts",
  "src/server/audit/cap-json.ts",
  "src/server/settings/**",
  "src/server/env.ts",
  "scripts/**",
]

const NO_NEXT = {
  group: ["next", "next/*", "server-only"],
  message:
    "Không import next/* hay server-only trong code chạy ở worker (jobs, generation, gateways, image, storage, crypto, db, settings) - AGENTS.md quy tắc 7.",
}

/** sharp (native image codec) belongs to the image pipeline only. */
const SHARP = {
  group: ["sharp", "sharp/*"],
  message: "Chỉ src/server/image/** được import sharp - AGENTS.md quy tắc 7.",
}

/** no-restricted-imports for a set of files = the union of the groups that apply to them */
function restrict(files, patterns, ignores = []) {
  return {
    files,
    ignores,
    rules: { "no-restricted-imports": ["error", { patterns }] },
  }
}

const ALL_SRC = ["src/**/*.ts", "src/**/*.tsx", "scripts/**/*.ts"]

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "tests/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  // ESLint applies the LAST matching no-restricted-imports: every block lists all the groups that apply to its files.
  // everything outside the image pipeline and the worker-shared code: no sharp
  restrict(ALL_SRC, [SHARP], [...WORKER_SHARED, "src/server/image/**"]),
  // worker-shared code (minus the image pipeline): no next/*, no sharp
  restrict(WORKER_SHARED, [NO_NEXT, SHARP], ["src/server/image/**"]),
  // the image pipeline: no next/* (sharp allowed)
  restrict(["src/server/image/**"], [NO_NEXT]),
  {
    // Client components must not reach into server code (type-only imports are fine).
    files: ["src/components/**/*.ts", "src/components/**/*.tsx"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/*", "@/server/**"],
              allowTypeImports: true,
              message:
                "Component không được import code server (chỉ được import type) - AGENTS.md quy tắc 7.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".claude/**",
    ".agents/**",
    ".next/**",
    ".next-*/**",
    "out/**",
    "build/**",
    "dist/**",
    "next-env.d.ts",
    "drizzle/**",
    "gateway/**",
    "vendor/**",
    "tmp/**",
    "data/**",
    "test-results/**",
    "playwright-report/**",
  ]),
])

export default eslintConfig
