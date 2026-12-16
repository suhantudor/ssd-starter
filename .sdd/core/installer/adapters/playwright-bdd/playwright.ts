import { devices } from "@playwright/test";
import { defineBddConfig } from "playwright-bdd";

export interface SddBddOptions {
  authenticatedStorageState?: string;
}

const BDD_FEATURES = ".sdd/project/specs/**/scenarios/*.feature";
const BDD_FEATURES_ROOT = ".sdd/project/specs";
const BDD_STEPS = [".sdd/project/bdd/fixtures.ts", ".sdd/project/bdd/steps/**/*.ts"];

export function createSddBddProjects(options: SddBddOptions = {}) {
  const { authenticatedStorageState } = options;

  return [
    {
      name: "bdd-web",
      testDir: defineBddConfig({
        outputDir: ".sdd/.cache/bdd/web",
        featuresRoot: BDD_FEATURES_ROOT,
        features: BDD_FEATURES,
        steps: BDD_STEPS,
        tags: "@web",
      }),
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "bdd-customer",
      testDir: defineBddConfig({
        outputDir: ".sdd/.cache/bdd/customer",
        featuresRoot: BDD_FEATURES_ROOT,
        features: BDD_FEATURES,
        steps: BDD_STEPS,
        tags: "@customer",
      }),
      use: { ...devices["Desktop Chrome"], storageState: authenticatedStorageState },
    },
    {
      name: "bdd-admin",
      testDir: defineBddConfig({
        outputDir: ".sdd/.cache/bdd/admin",
        featuresRoot: BDD_FEATURES_ROOT,
        features: BDD_FEATURES,
        steps: BDD_STEPS,
        tags: "@admin",
      }),
      use: { ...devices["Desktop Chrome"], storageState: authenticatedStorageState },
    },
  ];
}
