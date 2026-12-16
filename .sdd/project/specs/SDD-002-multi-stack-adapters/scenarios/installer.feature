@adapter @cli @spec:SDD-002
Feature: Multi-Stack Installer & Core Upgrades
  As a developer adopting sdd-kit across diverse repositories
  I want automatic stack detection and safe core upgrades
  So that every repository gets the right BDD adapter without losing project configuration

  Rule: Installer detects stack conventions and isolates core from project files

    @happy-path
    Scenario Outline: Auto-detecting project stack scaffolds the matching BDD adapter
      Given an empty repository containing "<marker>"
      When I run "init.mjs" targeting that repository
      Then ".sdd/project/config.json" should configure adapter "<adapter>"
      And ".sdd/project/bdd/<expected_file>" should exist

      Examples:
        | marker               | adapter         | expected_file        |
        | playwright.config.ts | playwright-bdd  | playwright.ts        |
        | vitest.config.ts     | vitest-cucumber | vitest.bdd.config.ts |
        | pyproject.toml       | pytest-bdd      | test_bdd.py          |
        | go.mod               | godog           | sdd_test.go          |

    @happy-path
    Scenario: Upgrading core refreshes .sdd/core without touching .sdd/project
      Given an opted-in repository with customized ".sdd/project/config.json"
      And a stale file inside ".sdd/core/"
      When I run "init.mjs --upgrade-core"
      Then the stale file in ".sdd/core/" should be removed
      And ".sdd/project/config.json" should remain byte-for-byte unchanged

    @validation
    Scenario: Passing an unsupported adapter name fails with a clear error
      When I run "init.mjs --adapter unknown-runner"
      Then the command should exit with a non-zero status
      And the error should mention "Unsupported adapter"

    @conflict
    Scenario: Re-running init preserves existing project config unless --force is passed
      Given an opted-in repository with customized ".sdd/project/config.json"
      When I run "init.mjs" without "--force"
      Then ".sdd/project/config.json" should retain the existing project customization
