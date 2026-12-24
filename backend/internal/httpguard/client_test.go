package httpguard

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestIsBlockedIP(t *testing.T) {
	blocked := []string{
		"0.0.0.0",
		"127.0.0.1",
		"127.5.5.5",
		"10.0.0.1",
		"172.16.0.1",
		"192.168.1.10",
		"100.64.0.1",
		"169.254.169.254",
		"198.18.0.1",
		"224.0.0.1",
		"::1",
		"::",
		"fc00::1",
		"fd12:3456::1",
		"fe80::1",
		"ff02::1",
		"::ffff:127.0.0.1",
		"::ffff:169.254.169.254",
		"64:ff9b::1",
		"2002:c000:0201::",
	}
	for _, s := range blocked {
		ip := net.ParseIP(s)
		if !IsBlockedIP(ip) {
			t.Errorf("expected IP %s to be blocked", s)
		}
	}
	if !IsBlockedIP(nil) {
		t.Error("expected nil IP to be blocked")
	}

	allowed := []string{
		"93.184.216.34",
		"1.1.1.1",
		"8.8.8.8",
		"2606:2800:220:1:248:1893:25c8:1946",
	}
	for _, s := range allowed {
		ip := net.ParseIP(s)
		if IsBlockedIP(ip) {
			t.Errorf("expected public IP %s to be allowed", s)
		}
	}
}

func TestClientBlocksSSRFAndSchemes(t *testing.T) {
	ctx := context.Background()

	cases := []struct {
		name     string
		req      Request
		wantCode string
	}{
		{"http scheme blocked by default", Request{Method: "GET", URL: "https://127.0.0.1/secret"}, "http_blocked_host"},
		{"insecure http rejected", Request{Method: "GET", URL: "http://example.com"}, "http_invalid_url"},
		{"file scheme rejected", Request{Method: "GET", URL: "file:///etc/passwd"}, "http_blocked_host"},
		{"userinfo rejected", Request{Method: "GET", URL: "https://user:pass@example.com"}, "http_invalid_url"},
		{"metadata ip rejected", Request{Method: "GET", URL: "https://169.254.169.254/latest/meta-data/"}, "http_blocked_host"},
		{"ipv6 loopback rejected", Request{Method: "GET", URL: "https://[::1]/"}, "http_blocked_host"},
		{"method DELETE rejected", Request{Method: "DELETE", URL: "https://example.com"}, "http_invalid_method"},
		{"oversized POST body", Request{Method: "POST", URL: "https://example.com", Body: strings.Repeat("x", DefaultMaxRequestBytes+1)}, "http_limit_exceeded"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			client := NewClient(DefaultConfig())
			resp := client.Do(ctx, tc.req)
			if resp.OK {
				t.Fatalf("expected failure %s, got OK", tc.wantCode)
			}
			if resp.Code != tc.wantCode {
				t.Fatalf("expected code %s, got %s (%s)", tc.wantCode, resp.Code, resp.Message)
			}
		})
	}
}

func TestClientDisabledAndAllowlist(t *testing.T) {
	disabled := NewClient(Config{Enabled: false})
	if resp := disabled.Do(context.Background(), Request{Method: "GET", URL: "https://example.com"}); resp.Code != "http_disabled" {
		t.Fatalf("expected http_disabled, got %+v", resp)
	}

	restricted := NewClient(Config{
		Enabled:      true,
		AllowedHosts: []string{"api.example.com", ".allowed.org"},
		resolveIPs: func(_ context.Context, _ string) ([]net.IP, error) {
			return []net.IP{net.ParseIP("93.184.216.34")}, nil
		},
	})
	if resp := restricted.Do(context.Background(), Request{Method: "GET", URL: "https://evil.example.net"}); resp.Code != "http_blocked_host" {
		t.Fatalf("expected http_blocked_host for non-allowlisted host, got %+v", resp)
	}
	if !isHostAllowed("sub.allowed.org", []string{".allowed.org"}) {
		t.Fatal("expected suffix match to succeed")
	}
	if !isHostAllowed("allowed.org", []string{".allowed.org"}) {
		t.Fatal("expected bare domain suffix match to succeed")
	}
	if !isHostAllowed("API.EXAMPLE.COM.", []string{"api.example.com"}) {
		t.Fatal("expected case-insensitive trailing-dot match to succeed")
	}
}

func TestClientDNSRebindingPinnedIPAndGetPost(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/get":
			_, _ = w.Write([]byte("hello from server"))
		case "/post":
			b, _ := io.ReadAll(r.Body)
			_, _ = w.Write([]byte("echo:" + string(b)))
		case "/redir-ok":
			http.Redirect(w, r, "/get", http.StatusFound)
		case "/redir-loop":
			http.Redirect(w, r, "/redir-loop", http.StatusFound)
		case "/redir-ssrf":
			http.Redirect(w, r, "http://169.254.169.254/latest/meta-data/", http.StatusFound)
		case "/big":
			_, _ = w.Write([]byte(strings.Repeat("a", DefaultMaxResponseBytes+10)))
		case "/binary":
			_, _ = w.Write([]byte{0xff, 0xfe, 0xfd})
		case "/slow":
			time.Sleep(250 * time.Millisecond)
			_, _ = w.Write([]byte("too late"))
		}
	}))
	defer srv.Close()

	// Allow connecting to httptest.Server ONLY inside this unit test via unexported hooks.
	allowTestServer := func(cfg Config) *Client {
		cfg.ipCheck = func(ip net.IP) bool {
			return ip.Equal(net.ParseIP("169.254.169.254"))
		}
		return NewClient(cfg)
	}

	c := allowTestServer(Config{
		Enabled:           true,
		AllowInsecureHTTP: true,
		MaxRequests:       3,
		Timeout:           100 * time.Millisecond,
		MaxRedirects:      2,
	})

	ctx := context.Background()
	if r := c.Do(ctx, Request{Method: "GET", URL: srv.URL + "/get"}); !r.OK || r.Body != "hello from server" {
		t.Fatalf("GET failed: %+v", r)
	}
	if r := c.Do(ctx, Request{Method: "POST", URL: srv.URL + "/post", Body: "hi"}); !r.OK || r.Body != "echo:hi" {
		t.Fatalf("POST failed: %+v", r)
	}
	if r := c.Do(ctx, Request{Method: "GET", URL: srv.URL + "/get"}); !r.OK {
		t.Fatalf("3rd GET should succeed: %+v", r)
	}
	if r := c.Do(ctx, Request{Method: "GET", URL: srv.URL + "/get"}); r.OK || r.Code != "http_limit_exceeded" {
		t.Fatalf("4th GET should hit MaxRequests: %+v", r)
	}

	// Test SSRF redirect blocked.
	c2 := allowTestServer(Config{Enabled: true, AllowInsecureHTTP: true})
	if r := c2.Do(ctx, Request{Method: "GET", URL: srv.URL + "/redir-ssrf"}); r.OK || r.Code != "http_blocked_host" {
		t.Fatalf("expected http_blocked_host on SSRF redirect, got %+v", r)
	}
	// Test too many redirects.
	if r := c2.Do(ctx, Request{Method: "GET", URL: srv.URL + "/redir-loop"}); r.OK || r.Code != "http_limit_exceeded" {
		t.Fatalf("expected http_limit_exceeded on redirect loop, got %+v", r)
	}
	// Test oversized response.
	if r := c2.Do(ctx, Request{Method: "GET", URL: srv.URL + "/big"}); r.OK || r.Code != "http_limit_exceeded" {
		t.Fatalf("expected http_limit_exceeded on big body, got %+v", r)
	}
	// Test invalid UTF-8 response.
	if r := c2.Do(ctx, Request{Method: "GET", URL: srv.URL + "/binary"}); r.OK || r.Code != "http_invalid_response" {
		t.Fatalf("expected http_invalid_response on binary body, got %+v", r)
	}
	// Test timeout.
	cSlow := allowTestServer(Config{Enabled: true, AllowInsecureHTTP: true, Timeout: 60 * time.Millisecond})
	if r := cSlow.Do(ctx, Request{Method: "GET", URL: srv.URL + "/slow"}); r.OK || r.Code != "http_timeout" {
		t.Fatalf("expected http_timeout on slow server, got %+v", r)
	}

	// Test DNS rebinding: first resolve returns public IP, second resolve returns private IP -> blocked.
	var calls atomic.Int32
	cRebind := NewClient(Config{
		Enabled: true,
		resolveIPs: func(_ context.Context, _ string) ([]net.IP, error) {
			if calls.Add(1) == 1 {
				return []net.IP{net.ParseIP("93.184.216.34")}, nil
			}
			return []net.IP{net.ParseIP("127.0.0.1")}, nil
		},
	})
	if r := cRebind.Do(ctx, Request{Method: "GET", URL: "https://rebind.example.com/"}); r.OK || r.Code != "http_blocked_host" {
		t.Fatalf("expected http_blocked_host on DNS rebind, got %+v", r)
	}
}
