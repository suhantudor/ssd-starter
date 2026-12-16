package bdd

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/cucumber/godog"
)

// APIScenarioContext holds per-scenario HTTP request/response state.
type APIScenarioContext struct {
	BaseURL     string
	Client      *http.Client
	Headers     map[string]string
	LastStatus  int
	LastBody    []byte
	LastJSON    any
	HasResponse bool
}

// NewAPIScenarioContext constructs a scenario context targeting baseURL.
func NewAPIScenarioContext(baseURL string) *APIScenarioContext {
	return &APIScenarioContext{
		BaseURL: strings.TrimRight(baseURL, "/"),
		Client:  &http.Client{Timeout: 15 * time.Second},
		Headers: make(map[string]string),
	}
}

// Reset clears mutable state between scenarios.
func (a *APIScenarioContext) Reset() {
	a.Headers = make(map[string]string)
	a.LastStatus = 0
	a.LastBody = nil
	a.LastJSON = nil
	a.HasResponse = false
}

func (a *APIScenarioContext) buildURL(path string) string {
	if strings.HasPrefix(path, "http://") || strings.HasPrefix(path, "https://") {
		return path
	}
	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	return a.BaseURL + path
}

func (a *APIScenarioContext) doRequest(method, path string, body []byte) error {
	var bodyReader io.Reader
	if body != nil {
		bodyReader = bytes.NewReader(body)
	}

	req, err := http.NewRequest(method, a.buildURL(path), bodyReader)
	if err != nil {
		return fmt.Errorf("create request %s %s: %w", method, path, err)
	}

	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for key, val := range a.Headers {
		req.Header.Set(key, val)
	}

	resp, err := a.Client.Do(req)
	if err != nil {
		return fmt.Errorf("execute request %s %s: %w", method, path, err)
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return fmt.Errorf("read response body: %w", err)
	}

	a.LastStatus = resp.StatusCode
	a.LastBody = raw
	a.HasResponse = true

	var parsed any
	if len(bytes.TrimSpace(raw)) > 0 && json.Unmarshal(raw, &parsed) == nil {
		a.LastJSON = parsed
	} else {
		a.LastJSON = nil
	}

	return nil
}

func getByPath(data any, path string) (any, bool) {
	if data == nil {
		return nil, false
	}
	segments := strings.Split(path, ".")
	current := data
	for _, seg := range segments {
		if seg == "" {
			continue
		}
		m, ok := current.(map[string]any)
		if !ok {
			return nil, false
		}
		val, exists := m[seg]
		if !exists {
			return nil, false
		}
		current = val
	}
	return current, true
}

// RegisterAPISteps wires reusable HTTP/JSON Gherkin steps onto ctx.
func RegisterAPISteps(ctx *godog.ScenarioContext, api *APIScenarioContext) {
	ctx.Step(`^I set header "([^"]*)" to "([^"]*)"$`, func(key, value string) error {
		api.Headers[key] = value
		return nil
	})

	ctx.Step(`^I am authenticated with bearer token "([^"]*)"$`, func(token string) error {
		api.Headers["Authorization"] = "Bearer " + token
		return nil
	})

	ctx.Step(`^I send a (GET|POST|PUT|PATCH|DELETE) request to "([^"]*)"$`, func(method, path string) error {
		return api.doRequest(method, path, nil)
	})

	ctx.Step(`^I send a (GET|POST|PUT|PATCH|DELETE) request to "([^"]*)" with JSON body:$`, func(method, path string, body *godog.DocString) error {
		trimmed := bytes.TrimSpace([]byte(body.Content))
		var js any
		if err := json.Unmarshal(trimmed, &js); err != nil {
			return fmt.Errorf("invalid JSON docString: %w", err)
		}
		return api.doRequest(method, path, trimmed)
	})

	ctx.Step(`^the response status should be (\d+)$`, func(expected int) error {
		if !api.HasResponse {
			return fmt.Errorf("expected an API response to be captured")
		}
		if api.LastStatus != expected {
			return fmt.Errorf("expected status %d, got %d (body: %s)", expected, api.LastStatus, string(api.LastBody))
		}
		return nil
	})

	ctx.Step(`^the response should be ok$`, func() error {
		if !api.HasResponse {
			return fmt.Errorf("expected an API response to be captured")
		}
		if api.LastStatus < 200 || api.LastStatus >= 300 {
			return fmt.Errorf("expected 2xx status, got %d (body: %s)", api.LastStatus, string(api.LastBody))
		}
		return nil
	})

	ctx.Step(`^the response should not be ok$`, func() error {
		if !api.HasResponse {
			return fmt.Errorf("expected an API response to be captured")
		}
		if api.LastStatus >= 200 && api.LastStatus < 300 {
			return fmt.Errorf("expected non-2xx status, got %d", api.LastStatus)
		}
		return nil
	})

	ctx.Step(`^the JSON body should have boolean "([^"]*)" equal to (true|false)$`, func(jsonPath, rawExpected string) error {
		if api.LastJSON == nil {
			return fmt.Errorf("expected JSON response, got: %s", string(api.LastBody))
		}
		expected, _ := strconv.ParseBool(rawExpected)
		actual, ok := getByPath(api.LastJSON, jsonPath)
		if !ok {
			return fmt.Errorf("JSON path %q not found", jsonPath)
		}
		actualBool, isBool := actual.(bool)
		if !isBool || actualBool != expected {
			return fmt.Errorf("expected %s=%v, got %v", jsonPath, expected, actual)
		}
		return nil
	})

	ctx.Step(`^the JSON body should have "([^"]*)" equal to "([^"]*)"$`, func(jsonPath, expected string) error {
		if api.LastJSON == nil {
			return fmt.Errorf("expected JSON response, got: %s", string(api.LastBody))
		}
		actual, ok := getByPath(api.LastJSON, jsonPath)
		if !ok {
			return fmt.Errorf("JSON path %q not found", jsonPath)
		}
		if fmt.Sprint(actual) != expected {
			return fmt.Errorf("expected %s=%q, got %q", jsonPath, expected, fmt.Sprint(actual))
		}
		return nil
	})

	ctx.Step(`^the JSON path "([^"]*)" should be an array$`, func(jsonPath string) error {
		if api.LastJSON == nil {
			return fmt.Errorf("expected JSON response, got: %s", string(api.LastBody))
		}
		actual, ok := getByPath(api.LastJSON, jsonPath)
		if !ok {
			return fmt.Errorf("JSON path %q not found", jsonPath)
		}
		if _, isArr := actual.([]any); !isArr {
			return fmt.Errorf("expected %s to be a JSON array, got %T", jsonPath, actual)
		}
		return nil
	})

	ctx.Step(`^the JSON path "([^"]*)" should exist$`, func(jsonPath string) error {
		if api.LastJSON == nil {
			return fmt.Errorf("expected JSON response, got: %s", string(api.LastBody))
		}
		if _, ok := getByPath(api.LastJSON, jsonPath); !ok {
			return fmt.Errorf("expected JSON path %q to exist", jsonPath)
		}
		return nil
	})

	ctx.Step(`^the JSON error code should match "([^"]*)"$`, func(pattern string) error {
		if api.LastJSON == nil {
			return fmt.Errorf("expected JSON response, got: %s", string(api.LastBody))
		}
		var code string
		if val, ok := getByPath(api.LastJSON, "error.code"); ok {
			code = fmt.Sprint(val)
		} else if val, ok := getByPath(api.LastJSON, "code"); ok {
			code = fmt.Sprint(val)
		}
		re, err := regexp.Compile(pattern)
		if err != nil {
			return fmt.Errorf("invalid error code regex %q: %w", pattern, err)
		}
		if !re.MatchString(code) {
			return fmt.Errorf("expected error code %q to match %q", code, pattern)
		}
		return nil
	})
}
