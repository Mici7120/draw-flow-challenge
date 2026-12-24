package httpguard

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"sync/atomic"
	"time"
	"unicode/utf8"
)

const (
	DefaultMaxRequests      = 5
	DefaultTimeout          = 3 * time.Second
	DefaultMaxRequestBytes  = 16 * 1024
	DefaultMaxResponseBytes = 64 * 1024
	DefaultMaxRedirects     = 3
)

var (
	errBlockedHost  = errors.New("blocked host")
	errInvalidURL   = errors.New("invalid url")
	errTooManyRedir = errors.New("too many redirects")

	blockedPrefixes = mustParsePrefixes([]string{
		"0.0.0.0/8",
		"10.0.0.0/8",
		"100.64.0.0/10",
		"127.0.0.0/8",
		"169.254.0.0/16",
		"172.16.0.0/12",
		"192.0.0.0/24",
		"192.168.0.0/16",
		"198.18.0.0/15",
		"224.0.0.0/4",
		"240.0.0.0/4",
		"::/128",
		"::1/128",
		"64:ff9b::/96",
		"100::/64",
		"2002::/16",
		"fc00::/7",
		"fe80::/10",
		"ff00::/8",
	})
)

func mustParsePrefixes(raw []string) []netip.Prefix {
	out := make([]netip.Prefix, 0, len(raw))
	for _, s := range raw {
		out = append(out, netip.MustParsePrefix(s))
	}
	return out
}

// Config configures the host-mediated SSRF-safe HTTP client.
type Config struct {
	Enabled           bool
	AllowInsecureHTTP bool
	AllowedHosts      []string
	MaxRequests       int
	Timeout           time.Duration
	MaxRequestBytes   int64
	MaxResponseBytes  int64
	MaxRedirects      int

	// Unexported test hooks; nil in production.
	resolveIPs func(ctx context.Context, host string) ([]net.IP, error)
	dialAddr   func(ctx context.Context, network, addr string) (net.Conn, error)
	ipCheck    func(ip net.IP) bool
}

// DefaultConfig returns the production-safe defaults (enabled, HTTPS-only, strict SSRF blocking).
func DefaultConfig() Config {
	return Config{
		Enabled:           true,
		AllowInsecureHTTP: false,
		MaxRequests:       DefaultMaxRequests,
		Timeout:           DefaultTimeout,
		MaxRequestBytes:   DefaultMaxRequestBytes,
		MaxResponseBytes:  DefaultMaxResponseBytes,
		MaxRedirects:      DefaultMaxRedirects,
	}
}

// Request describes a single outbound HTTP request issued by the sandboxed program.
type Request struct {
	Method string `json:"method"`
	URL    string `json:"url"`
	Body   string `json:"body,omitempty"`
}

// Response is the sanitized JSON payload sent back to the Python sandbox.
type Response struct {
	OK      bool   `json:"ok"`
	Body    string `json:"body,omitempty"`
	Code    string `json:"code,omitempty"`
	Message string `json:"message,omitempty"`
}

// Client enforces SSRF protections, allowlists, timeouts, and size/count caps.
// Create one Client per program execution so MaxRequests resets cleanly per run.
type Client struct {
	cfg        Config
	httpClient *http.Client
	count      atomic.Int64
}

// NewClient constructs a Client with safe defaults for zero-valued fields.
func NewClient(cfg Config) *Client {
	if cfg.MaxRequests <= 0 {
		cfg.MaxRequests = DefaultMaxRequests
	}
	if cfg.Timeout <= 0 {
		cfg.Timeout = DefaultTimeout
	}
	if cfg.MaxRequestBytes <= 0 {
		cfg.MaxRequestBytes = DefaultMaxRequestBytes
	}
	if cfg.MaxResponseBytes <= 0 {
		cfg.MaxResponseBytes = DefaultMaxResponseBytes
	}
	if cfg.MaxRedirects <= 0 {
		cfg.MaxRedirects = DefaultMaxRedirects
	}

	// Normalize allowed hosts.
	if len(cfg.AllowedHosts) > 0 {
		norm := make([]string, 0, len(cfg.AllowedHosts))
		for _, h := range cfg.AllowedHosts {
			trimmed := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(h)), ".")
			if trimmed != "" {
				norm = append(norm, trimmed)
			}
		}
		cfg.AllowedHosts = norm
	}

	c := &Client{cfg: cfg}
	baseDialer := &net.Dialer{Timeout: cfg.Timeout}
	dialFn := cfg.dialAddr
	if dialFn == nil {
		dialFn = baseDialer.DialContext
	}
	resolveFn := cfg.resolveIPs
	if resolveFn == nil {
		resolveFn = defaultResolveIPs
	}
	isBlocked := cfg.ipCheck
	if isBlocked == nil {
		isBlocked = IsBlockedIP
	}

	transport := &http.Transport{
		Proxy: nil, // Never bypass SSRF checks via HTTP_PROXY/HTTPS_PROXY.
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, errInvalidURL
			}
			if !isHostAllowed(host, c.cfg.AllowedHosts) {
				return nil, errBlockedHost
			}
			ips, err := resolveFn(ctx, host)
			if err != nil || len(ips) == 0 {
				return nil, errBlockedHost
			}
			for _, ip := range ips {
				if isBlocked(ip) {
					return nil, errBlockedHost
				}
			}
			// Pin the first validated IP directly to prevent DNS rebinding / TOCTOU.
			pinned := net.JoinHostPort(ips[0].String(), port)
			return dialFn(ctx, network, pinned)
		},
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          4,
		IdleConnTimeout:       10 * time.Second,
		TLSHandshakeTimeout:   cfg.Timeout,
		ResponseHeaderTimeout: cfg.Timeout,
		DisableCompression:    false,
	}

	c.httpClient = &http.Client{
		Transport: transport,
		Timeout:   cfg.Timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= c.cfg.MaxRedirects {
				return errTooManyRedir
			}
			return c.validateTargetURL(req.URL)
		},
	}

	return c
}

// IsBlockedIP returns true when ip belongs to any loopback, private, link-local,
// cloud-metadata, CGNAT, multicast, unspecified, or transition address range.
func IsBlockedIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	addr, ok := netip.AddrFromSlice(ip)
	if !ok {
		return true
	}
	addr = addr.Unmap()
	if addr.IsLoopback() ||
		addr.IsPrivate() ||
		addr.IsLinkLocalUnicast() ||
		addr.IsLinkLocalMulticast() ||
		addr.IsInterfaceLocalMulticast() ||
		addr.IsMulticast() ||
		addr.IsUnspecified() {
		return true
	}
	for _, p := range blockedPrefixes {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

// Do validates and executes one outbound HTTP GET or POST request, returning a sanitized Response.
func (c *Client) Do(ctx context.Context, req Request) Response {
	if !c.cfg.Enabled {
		return fail("http_disabled", "HTTP requests are disabled on this server")
	}

	method := strings.ToUpper(strings.TrimSpace(req.Method))
	if method != http.MethodGet && method != http.MethodPost {
		return fail("http_invalid_method", "only GET and POST HTTP requests are allowed")
	}

	n := c.count.Add(1)
	if n > int64(c.cfg.MaxRequests) {
		return fail("http_limit_exceeded", fmt.Sprintf("HTTP request limit exceeded (max %d per run)", c.cfg.MaxRequests))
	}

	parsed, err := url.Parse(strings.TrimSpace(req.URL))
	if err != nil {
		return fail("http_invalid_url", "HTTP URL is invalid")
	}
	if err := c.validateTargetURL(parsed); err != nil {
		if errors.Is(err, errBlockedHost) {
			return fail("http_blocked_host", "HTTP request blocked: destination host or address is not allowed")
		}
		return fail("http_invalid_url", "HTTP URL must use a valid public https:// address")
	}

	if method == http.MethodPost && int64(len(req.Body)) > c.cfg.MaxRequestBytes {
		return fail("http_limit_exceeded", "HTTP request body exceeded the 16 KiB limit")
	}

	var bodyReader io.Reader
	if method == http.MethodPost {
		bodyReader = strings.NewReader(req.Body)
	}

	reqCtx, cancel := context.WithTimeout(ctx, c.cfg.Timeout)
	defer cancel()

	httpReq, err := http.NewRequestWithContext(reqCtx, method, parsed.String(), bodyReader)
	if err != nil {
		return fail("http_invalid_url", "HTTP URL is invalid")
	}
	httpReq.Header.Set("User-Agent", "draw-flow-sandbox/1.0")
	if method == http.MethodPost {
		httpReq.Header.Set("Content-Type", "text/plain; charset=utf-8")
	}

	// Pre-resolve & validate before handing to http.Client so literal IPs and DNS fail fast.
	host := parsed.Hostname()
	resolveFn := c.cfg.resolveIPs
	if resolveFn == nil {
		resolveFn = defaultResolveIPs
	}
	isBlocked := c.cfg.ipCheck
	if isBlocked == nil {
		isBlocked = IsBlockedIP
	}
	ips, err := resolveFn(reqCtx, host)
	if err != nil {
		if errors.Is(reqCtx.Err(), context.DeadlineExceeded) {
			return fail("http_timeout", "HTTP request timed out")
		}
		return fail("http_blocked_host", "HTTP request blocked: destination host could not be resolved")
	}
	if len(ips) == 0 {
		return fail("http_blocked_host", "HTTP request blocked: destination host or address is not allowed")
	}
	for _, ip := range ips {
		if isBlocked(ip) {
			return fail("http_blocked_host", "HTTP request blocked: destination host or address is not allowed")
		}
	}

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		if errors.Is(err, errBlockedHost) {
			return fail("http_blocked_host", "HTTP request blocked: destination host or address is not allowed")
		}
		if errors.Is(err, errInvalidURL) {
			return fail("http_invalid_url", "HTTP URL must use a valid public https:// address")
		}
		if errors.Is(err, errTooManyRedir) {
			return fail("http_limit_exceeded", fmt.Sprintf("HTTP request exceeded redirect limit (max %d)", c.cfg.MaxRedirects))
		}
		if errors.Is(err, context.DeadlineExceeded) || errors.Is(reqCtx.Err(), context.DeadlineExceeded) {
			return fail("http_timeout", "HTTP request timed out")
		}
		return fail("http_request_failed", "HTTP request failed")
	}
	defer func() { _ = resp.Body.Close() }()

	data, err := io.ReadAll(io.LimitReader(resp.Body, c.cfg.MaxResponseBytes+1))
	if err != nil {
		if errors.Is(reqCtx.Err(), context.DeadlineExceeded) {
			return fail("http_timeout", "HTTP request timed out")
		}
		return fail("http_request_failed", "failed to read HTTP response")
	}
	if int64(len(data)) > c.cfg.MaxResponseBytes {
		return fail("http_limit_exceeded", "HTTP response exceeded the 64 KiB limit")
	}
	if !utf8.Valid(data) {
		return fail("http_invalid_response", "HTTP response body is not valid UTF-8 text")
	}

	return Response{
		OK:   true,
		Body: string(data),
	}
}

func (c *Client) validateTargetURL(u *url.URL) error {
	if u == nil {
		return errInvalidURL
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "https" && !(c.cfg.AllowInsecureHTTP && scheme == "http") {
		if scheme == "file" || scheme == "ftp" || scheme == "data" || scheme == "gopher" {
			return errBlockedHost
		}
		return errInvalidURL
	}
	if u.User != nil {
		return errInvalidURL
	}
	host := u.Hostname()
	if host == "" {
		return errInvalidURL
	}
	if !isHostAllowed(host, c.cfg.AllowedHosts) {
		return errBlockedHost
	}
	if ip := net.ParseIP(host); ip != nil {
		check := c.cfg.ipCheck
		if check == nil {
			check = IsBlockedIP
		}
		if check(ip) {
			return errBlockedHost
		}
	}
	return nil
}

func isHostAllowed(host string, allowlist []string) bool {
	if len(allowlist) == 0 {
		return true
	}
	norm := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(host)), ".")
	for _, entry := range allowlist {
		if strings.HasPrefix(entry, ".") {
			bare := strings.TrimPrefix(entry, ".")
			if norm == bare || strings.HasSuffix(norm, entry) {
				return true
			}
		} else if norm == entry {
			return true
		}
	}
	return false
}

func defaultResolveIPs(ctx context.Context, host string) ([]net.IP, error) {
	if ip := net.ParseIP(host); ip != nil {
		return []net.IP{ip}, nil
	}
	addrs, err := net.DefaultResolver.LookupIPAddr(ctx, host)
	if err != nil {
		return nil, err
	}
	ips := make([]net.IP, 0, len(addrs))
	for _, a := range addrs {
		ips = append(ips, a.IP)
	}
	return ips, nil
}

func fail(code, msg string) Response {
	return Response{
		OK:      false,
		Code:    code,
		Message: msg,
	}
}
