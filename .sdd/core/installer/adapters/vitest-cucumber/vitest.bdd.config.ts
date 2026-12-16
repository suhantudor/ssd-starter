import { defineConfig } from "vitest/config";

/**
 * Vitest configuration for headless TypeScript BDD tests under .sdd/project/bdd/steps/.
 * Pair with `@amiceli/vitest-cucumber` (loadFeature / describeFeature).
 */
export default defineConfig({
  test: {
    include: [".sdd/project/bdd/steps/**/*.test.ts", ".sdd/project/bdd/steps/**/*.spec.ts"],
  },
});
