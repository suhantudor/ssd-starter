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
