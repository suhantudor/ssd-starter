# Configuration Reference

## `.sdd/project/config.json`

Validated against `.sdd/core/schemas/config.schema.json` by `sdd doctor`:

```json
{
  "schemaVersion": 3,
  "enabled": true,
  "projectName": "my-app",
  "idPrefix": "APP",
  "profile": "standard",
  "languages": ["ts"],
  "customLanguages": {},
  "specsDir": ".sdd/project/specs",
  "archiveDir": ".sdd/project/archive",
  "budgetFile": ".sdd/project/budget.json",
  "ledgerFile": ".sdd/project/ledger.csv",
  "workspaces": {},
  "surfaces": {},
  "grouping": {
    "mode": "auto",
    "defaultGroup": "web",
    "foundationCode": "FND",
    "minGroupsToActivate": 2
  },
  "groups": {
    "admin": "ADM",
    "customer": "CUS",
    "web": "WEB"
  },
  "discovery": {
    "scanners": "auto",
    "customScanners": [],
    "foundations": "auto",
    "customFoundations": []
  },
  "lifecycle": {
    "allowConcurrentSpecs": false,
    "enforceTransitions": null,
    "phases": null,
    "transitions": null
  },
  "focus": {
    "requireConfirmation": true
  },
  "plugins": {
    "coreEnabled": [],
    "projectDisabled": []
  },
  "guard": {
    "mode": "advisory",
    "protectedPaths": ["src/**"],
    "strictPaths": [],
    "guardShellCommands": false
  },
  "routing": {
    "SPEC": "pro",
    "SCENARIOS": "pro",
    "TESTS": "fast",
    "BUILD": "fast",
    "VERIFY": "fast",
    "REVIEW": "pro",
    "downgradeOnSoftWarn": false
  },
  "bdd": {
    "adapter": "playwright-bdd",
    "generatedDir": ".sdd/.cache/bdd",
    "resultsFile": ".sdd/.cache/last-results.json",
    "resultsFiles": [],
    "scopes": ["@web", "@customer", "@admin"]
  },
  "coverage": {
    "ignore": []
  },
  "conventions": {
    "architectureDocs": [],
    "implementationSkills": [],
    "errorCodePattern": "ERR_[A-Z]+_[1-5][0-9]{3}",
    "verifyCommands": ["npm test"]
  }
}
```

### Profiles (`lite` | `standard` | `strict`)

- **`lite`**: `SPEC -> BUILD -> VERIFY -> DONE`, scenarios optional, advisory guard.
- **`standard`** (default): `SPEC -> SCENARIOS -> TESTS -> BUILD -> VERIFY -> DONE`, scenarios required, advisory guard.
- **`strict`**: Adds `SECURITY_REVIEW`, enforces sequential/custom phase transitions, requires negative contract tags and `verification.json`, enables strict + shell-write guards.

### Spec-ID Grouping (`grouping` & `groups`)

`sdd-kit` keeps `.sdd/project/specs/` **flat** (no nested group folders) and encodes domain/portal areas directly in the **spec ID**: `<PREFIX>-<CODE>-<NNN>-<slug>` (e.g., `APP-ADM-001-users`, `APP-CUS-001-orders`, `APP-WEB-001-pricing`, and `APP-FND-001-environments` for foundations).

- **`grouping.mode`**:
  - `"auto"` (default): `sdd discover` inspects generic route segments and directory tokens across all 16 languages (zero framework-specific paths). **Landing pages stay flat** (`<PREFIX>-001`..`<PREFIX>-005` foundations, `<PREFIX>-006+` features) when fewer than `minGroupsToActivate` (default `2`) distinct groups are detected.
  - `"enabled"`: Always assign `<PREFIX>-<CODE>-<NNN>` IDs using `defaultGroup` when `--group` is omitted.
  - `"disabled"`: Force flat `<PREFIX>-<NNN>` IDs even on multi-area repositories.
- **`grouping.foundationCode`**: Short code for foundation specs when grouping is active (default `"FND"`). Set to `""`, `null`, or `false` to keep foundations as `<PREFIX>-001`..`005`.
- **`groups`**: Optional map supporting any custom names — either shorthand strings (`"merchant": "MRC", "driver": "DRV"`) or objects:

```json
"groups": {
  "admin": { "code": "ADM", "label": "Admin", "aliases": ["ops"], "scope": "@admin" },
  "customer": { "code": "CUS", "label": "Customer", "scope": "@customer" },
  "web": { "code": "WEB", "label": "Web", "scope": "@web", "fallback": true }
}
```

Optional `routePrefixes` and `paths` properties can be added inside a group object for unusual layouts, but are never required or hardcoded.

### Dashboard (`dashboard` & `lifecycleStatus`)

Optional fields used and written by the `sdd ui` dashboard. They are safe to edit by hand.

- **`projectName`**: shown as the dashboard title. The settings dialog in `sdd ui` updates it.
- **`lifecycleStatus`**: project lifecycle status shown on the Overview header. One of `planning`, `in-development`, `in-testing`, `released`, `maintenance`, `archived`. Default: `in-development`.
- **`dashboard.logo`**: dashboard logo. Accepts an emoji or short text, an image path inside the project (PNG, JPG, SVG, WebP, GIF, ICO, up to 2 MB, served from `/api/logo`), or an `http(s)`/`data:` image URL. Leave it out to use the default mark.

```json
"projectName": "my-app",
"lifecycleStatus": "in-development",
"dashboard": { "logo": "public/logo.svg" }
```

Spec-level development status is stored in each spec's `state.json` as `devStatus` (`not-started`, `in-progress`, `in-review`, `blocked`, `done`). The `sdd ui` spec page writes this field when you change the status.

### Microservices (one workspace per service)

For a microservice system, use one `.sdd/` workspace per service. Run `sdd init` in each service repository. Each service keeps its own specs, budget, hooks, and dashboard. Calls to other services are written in the owning or calling service's spec. No shared service map file is required.

### Monorepo `workspaces`

Define per-package overrides under `workspaces`:

```json
"workspaces": {
  "api": {
    "path": "packages/api",
    "idPrefix": "API",
    "protectedPaths": ["packages/api/src/**"],
    "strictPaths": [],
    "mode": "strict",
    "verifyCommands": ["pnpm --filter api test"]
  }
}
```

## `.sdd/project/budget.json`

Validated against `.sdd/core/schemas/budget.schema.json`:

```json
{
  "schemaVersion": 2,
  "currency": "USD",
  "defaults": {
    "budgetUsd": 20.0,
    "taskSoftWarnUsd": 5.0,
    "taskHardCapUsd": null,
    "phaseCaps": {},
    "enforcePhaseCaps": false,
    "softWarnPct": 75,
    "hardStopPct": 100,
    "hardCapBypass": false
  },
  "global": {
    "maxTotalUsd": 500.0,
    "softWarnPct": 75,
    "hardStopPct": 100,
    "enforce": false
  },
  "periods": {
    "dailyUsd": null,
    "weeklyUsd": null,
    "monthlyUsd": null,
    "enforce": false
  },
  "limits": {
    "maxTokensPerSpec": null,
    "maxInvocationsPerSpec": null,
    "maxFailedToolCalls": null,
    "maxWallClockMinutes": null,
    "enforce": false
  },
  "adhoc": {
    "trackSpend": true,
    "warnAtUsd": 10.0,
    "enforce": false
  },
  "specs": {
    "APP-001": { "budgetUsd": 25.0 }
  }
}
```

Use `sdd budget set <global|default|adhoc|SPEC-ID> <usd>`, `sdd budget record ...`, and `sdd budget bypass <SPEC-ID> <on|off>` to manage budgets safely.
