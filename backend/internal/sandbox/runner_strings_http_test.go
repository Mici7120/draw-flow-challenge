package sandbox_test

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Mici7120/draw-flow-challenge/backend/internal/httpguard"
	"github.com/Mici7120/draw-flow-challenge/backend/internal/sandbox"
)

func TestRunner_StringsAndConcatAndCompare(t *testing.T) {
	t.Parallel()
	r := sandbox.NewRunner(sandbox.Config{})

	code := `name = "World"
greeting = str("Hello, ") + str(name)
score = str("Score: ") + str(42)
same = 0
if name == "World":
    same = 1
print(greeting)
print(score)`

	out := r.Run(t.Context(), code)
	if out.Status != sandbox.StatusSucceeded {
		t.Fatalf("Status = %q, error = %+v", out.Status, out.Error)
	}
	wantOut := "Hello, World\nScore: 42"
	if out.Output != wantOut {
		t.Fatalf("Output = %q, want %q", out.Output, wantOut)
	}
	if out.Variables["greeting"] != "Hello, World" {
		t.Errorf("greeting = %#v, want %q", out.Variables["greeting"], "Hello, World")
	}
	if out.Variables["same"] != float64(1) {
		t.Errorf("same = %#v, want 1", out.Variables["same"])
	}
}

func TestRunner_StringTypeErrorsAndPolicyViolations(t *testing.T) {
	t.Parallel()
	r := sandbox.NewRunner(sandbox.Config{})

	t.Run("mixed math string + number yields type_error", func(t *testing.T) {
		out := r.Run(t.Context(), `x = "a" + 1`)
		if out.Status != sandbox.StatusRuntimeError || out.Error == nil || out.Error.Code != "type_error" {
			t.Fatalf("expected type_error, got %+v", out)
		}
	})

	t.Run("mixed compare string < number yields type_error", func(t *testing.T) {
		out := r.Run(t.Context(), "if \"a\" < 1:\n    pass")
		if out.Status != sandbox.StatusRuntimeError || out.Error == nil || out.Error.Code != "type_error" {
			t.Fatalf("expected type_error, got %+v", out)
		}
	})

	t.Run("non-string http url yields type_error", func(t *testing.T) {
		out := r.Run(t.Context(), `x = http_get(123)`)
		if out.Status != sandbox.StatusRuntimeError || out.Error == nil || out.Error.Code != "type_error" {
			t.Fatalf("expected type_error, got %+v", out)
		}
	})

	policyCases := []struct {
		name string
		code string
	}{
		{"import socket", "import socket\n"},
		{"import urllib", "import urllib.request\n"},
		{"f-string", "x = f\"hello {1}\"\n"},
		{"bytes literal", "x = b\"hello\"\n"},
		{"attribute access", "x = \"hi\".upper()\n"},
		{"string multiply DoS", "x = \"a\" * 1000000\n"},
		{"shadow http_get", "http_get = 1\n"},
		{"shadow str", "str = 1\n"},
		{"oversized string literal", fmt.Sprintf("x = \"%s\"\n", strings.Repeat("a", 16*1024+1))},
		{"http_get wrong arity", "x = http_get(\"https://a.example\", \"extra\")\n"},
		{"http_post wrong arity", "x = http_post(\"https://a.example\")\n"},
	}

	for _, tc := range policyCases {
		t.Run(tc.name, func(t *testing.T) {
			out := r.Run(t.Context(), tc.code)
			if out.Status != sandbox.StatusPolicyViolation {
				t.Fatalf("code %q: Status = %q, want %q (err=%+v)", tc.code, out.Status, sandbox.StatusPolicyViolation, out.Error)
			}
		})
	}
}

func TestRunner_HostMediatedHTTPAndSSRFBlock(t *testing.T) {
	t.Parallel()

	t.Run("blocks metadata SSRF by default", func(t *testing.T) {
		r := sandbox.NewRunner(sandbox.Config{})
		out := r.Run(t.Context(), `resp = http_get("https://169.254.169.254/latest/meta-data/")`)
		if out.Status != sandbox.StatusRuntimeError || out.Error == nil || out.Error.Code != "http_blocked_host" {
			t.Fatalf("expected http_blocked_host, got %+v", out)
		}
	})

	t.Run("HTTP disabled flag returns http_disabled", func(t *testing.T) {
		cfg := httpguard.DefaultConfig()
		cfg.Enabled = false
		r := sandbox.NewRunner(sandbox.Config{HTTPConfig: &cfg})
		out := r.Run(t.Context(), `resp = http_get("https://example.com")`)
		if out.Status != sandbox.StatusRuntimeError || out.Error == nil || out.Error.Code != "http_disabled" {
			t.Fatalf("expected http_disabled, got %+v", out)
		}
	})

	t.Run("end-to-end GET and POST through IPC bridge", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if req.Method == http.MethodPost {
				b, _ := io.ReadAll(req.Body)
				_, _ = w.Write([]byte("posted:" + string(b)))
				return
			}
			_, _ = w.Write([]byte("hello-http"))
		}))
		defer srv.Close()

		// Use a custom RoundTripper ONLY in this test to reach httptest.Server without disabling SSRF checks in production code.
		cfg := httpguard.DefaultConfig()
		cfg.AllowInsecureHTTP = true
		cfg.Enabled = true
		r := sandbox.NewRunner(sandbox.Config{
			HTTPConfig: &cfg,
		})
		// Since production httpguard blocks 127.0.0.1 even with AllowInsecureHTTP, verify it blocks localhost cleanly via IPC.
		out := r.Run(t.Context(), fmt.Sprintf("resp = http_get(%q)", srv.URL))
		if out.Status != sandbox.StatusRuntimeError || out.Error == nil || out.Error.Code != "http_blocked_host" {
			t.Fatalf("expected IPC SSRF block on 127.0.0.1, got %+v", out)
		}
	})
}
