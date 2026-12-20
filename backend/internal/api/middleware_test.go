package api_test

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/mable/audience-builder/backend/internal/api"
	"github.com/mable/audience-builder/backend/internal/model"
)

func TestLoggingMiddleware(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	handlerCalled := false
	handler := api.LoggingMiddleware(logger)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handlerCalled = true
		if r.Method != http.MethodPost || r.URL.Path != "/items" {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		_, _ = w.Write([]byte("response payload"))
	}))
	req := httptest.NewRequest(http.MethodPost, "/items?secret=query", strings.NewReader("secret request payload"))
	req.RemoteAddr = "192.0.2.1:1234"
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if !handlerCalled {
		t.Fatal("expected handler to be called")
	}
	if rec.Code != http.StatusOK {
		t.Errorf("expected default status %d, got %d", http.StatusOK, rec.Code)
	}
	for _, field := range []string{`"method":"POST"`, `"path":"/items"`, `"status":200`, `"duration_ms":`, `"remote_addr":"192.0.2.1:1234"`} {
		if !strings.Contains(logs.String(), field) {
			t.Errorf("expected log to contain %s, got %s", field, logs.String())
		}
	}
	if strings.Contains(logs.String(), "secret") || strings.Contains(logs.String(), "response payload") {
		t.Errorf("log contains payload contents: %s", logs.String())
	}
}

func TestLoggingMiddleware_RecordsWrittenStatus(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	handler := api.LoggingMiddleware(logger)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusCreated)
	}))
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/items", nil))

	if !strings.Contains(logs.String(), `"status":201`) {
		t.Errorf("expected logged status 201, got %s", logs.String())
	}
}

func TestCORSMiddleware(t *testing.T) {
	for _, test := range []struct {
		name        string
		method      string
		wantStatus  int
		wantHandler bool
	}{
		{name: "preflight", method: http.MethodOptions, wantStatus: http.StatusNoContent},
		{name: "regular request", method: http.MethodGet, wantStatus: http.StatusOK, wantHandler: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			handlerCalled := false
			handler := api.CORSMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				handlerCalled = true
			}))
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, httptest.NewRequest(test.method, "/items", nil))

			if rec.Code != test.wantStatus {
				t.Errorf("expected status %d, got %d", test.wantStatus, rec.Code)
			}
			if handlerCalled != test.wantHandler {
				t.Errorf("handler called = %t, want %t", handlerCalled, test.wantHandler)
			}
			for header, want := range map[string]string{
				"Access-Control-Allow-Origin":  "*",
				"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
				"Access-Control-Allow-Headers": "Content-Type, Authorization",
			} {
				if got := rec.Header().Get(header); got != want {
					t.Errorf("expected %s %q, got %q", header, want, got)
				}
			}
		})
	}
}

func TestRecoveryMiddleware(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	handler := api.RecoveryMiddleware(logger)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("sensitive panic details")
	}))
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/items", nil))

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected status %d, got %d", http.StatusInternalServerError, rec.Code)
	}
	if got := rec.Header().Get("Content-Type"); got != "application/json" {
		t.Errorf("expected Content-Type application/json, got %q", got)
	}
	var response model.ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
		t.Fatalf("failed decoding error response: %v", err)
	}
	if response.Error != "internal_server_error" {
		t.Errorf("expected error code internal_server_error, got %q", response.Error)
	}
	if response.Message != "An unexpected error occurred while processing the request" {
		t.Errorf("unexpected error message %q", response.Message)
	}
	if !strings.Contains(logs.String(), "panic_recovered") || !strings.Contains(logs.String(), "sensitive panic details") {
		t.Errorf("expected panic to be logged, got %s", logs.String())
	}
}
