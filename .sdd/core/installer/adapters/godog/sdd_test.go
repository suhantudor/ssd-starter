package bdd

import (
	"context"
	"os"
	"testing"

	"github.com/cucumber/godog"
)

func TestFeatures(t *testing.T) {
	if err := os.MkdirAll("../../.cache", 0o755); err != nil {
		t.Fatalf("failed to create .sdd/.cache directory: %v", err)
	}

	baseURL := os.Getenv("SDD_BASE_URL")
	if baseURL == "" {
		baseURL = "http://localhost:8080"
	}

	// Optional zero-server in-process testing:
	// server := httptest.NewServer(yourRouterOrHandler())
	// defer server.Close()
	// baseURL = server.URL

	suite := godog.TestSuite{
		Name: "sdd-bdd",
		ScenarioInitializer: func(ctx *godog.ScenarioContext) {
			apiCtx := NewAPIScenarioContext(baseURL)
			ctx.Before(func(c context.Context, _ *godog.Scenario) (context.Context, error) {
				apiCtx.Reset()
				return c, nil
			})
			RegisterAPISteps(ctx, apiCtx)
		},
		Options: &godog.Options{
			Format:   "pretty,cucumber:../../.cache/last-results.json",
			Paths:    []string{"../specs"},
			Tags:     os.Getenv("SDD_TAGS"),
			TestingT: t,
		},
	}

	if suite.Run() != 0 {
		t.Fatal("non-zero status returned, failed to run feature tests")
	}
}
