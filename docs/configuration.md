# Configuration Reference

## `.sdd/project/config.json`

```json
{
  "schemaVersion": 2,
  "enabled": true,
  "projectName": "my-app",
  "idPrefix": "APP",
  "languages": ["ts"],
  "specsDir": ".sdd/project/specs",
  "budgetFile": ".sdd/project/budget.json",
  "ledgerFile": ".sdd/project/ledger.csv",
  "focus": {
    "requireConfirmation": true
  },
  "plugins": {
    "coreEnabled": [],
    "projectDisabled": []
  },
  "guard": {
    "mode": "advisory",
    "protectedPaths": ["src/"],
    "strictPaths": []
  },
  "routing": {
    "SPEC": "pro",
    "SCENARIOS": "pro",
    "TESTS": "fast",
    "BUILD": "fast",
    "VERIFY": "fast",
    "REVIEW": "pro"
  },
  "bdd": {
    "adapter": "playwright-bdd",
    "generatedDir": ".sdd/.cache/bdd",
    "resultsFile": ".sdd/.cache/last-results.json",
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

## `.sdd/project/budget.json`

```json
{
  "schemaVersion": 2,
  "currency": "USD",
  "defaults": {
    "budgetUsd": 20.0,
    "taskSoftWarnUsd": 5.0,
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

Use `sdd budget set <global|default|adhoc|SPEC-ID> <usd>` and `sdd budget bypass <SPEC-ID> <on|off>` to update safely.
