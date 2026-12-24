---
type: plan
title: Plan — String Values & Sandboxed HTTP Request Blocks
description: Architecture, contracts, SSRF guard design, host-mediated sandbox IPC, and ordered task list for Sub-spec 4.
tags: [sdd, plan, strings, http, sandbox, ssrf, go, vue, typescript]
timestamp: 2026-12-20T21:38:00Z
topic: sdd
slug: strings-and-http-blocks
status: implemented
---

# Plan — String Values & Sandboxed HTTP Request Blocks

> Spec: [../specs/strings-and-http-blocks.md](../specs/strings-and-http-blocks.md) · Constitution: [../constitution.md](../constitution.md) · Status: draft (pending spec approval)
> Last updated: 2026-12-20

## 0. Global Constraints

- **Both workspaces touched cleanly:**
  - `backend/` — model, validation, Python codegen, host-mediated HTTP SSRF guard, sandbox runner/harness IPC, env config, tests.
  - `frontend/` — block catalog, guardrails, DrawFlow codec, `pythonPreview.ts` parity mirror, `programClient.ts` widened variable type, `BlockNodeCard` / `CodeRunPanel` / `tokens.css`, tests.
- **No direct network access inside Python:** `python3 -I -S`, empty `Env`, `RLIMIT_FSIZE = (0, 0)`, memory cap, and `ALLOWED_AST_NODES` stay strict. Zero `import`, `socket`, `urllib`, or `http` modules allowed in user Python.
- **Host-mediated HTTP IPC:** Python invokes `_safe_http_get(url)` / `_safe_http_post(url, body)` which send a single-line JSON request to the Go parent over a dedicated pipe and read back a single-line JSON response. Go executes the request through `internal/httpguard` (SSRF-safe `net/http` client).
- **Quality & coverage floor:** Both `backend/scripts/verify.sh` (≥ 80% coverage per core package, `go test -race`) and `frontend/scripts/verify.sh` (Prettier, ESLint `--max-warnings=0`, `vue-tsc`, Vitest coverage, Vite build, `axe-core` 0 violations) must pass.
- **PR budget note:** Because this spans both `backend/` and `frontend/`, keep the implementation split cleanly or land as a single PR left open for human review (matching `D-0006`/`D-0009`/`D-0012` — `REVIEW.md` always-human paths include `backend/internal/sandbox/*`).

## 1. Architecture

```text
Frontend (Vue 3 + TS)                      Backend (Go 1.24 + Chi)
─────────────────────                      ───────────────────────
[ BlockCatalog & Guardrails ]              [ internal/program ]
  + string, concat, http_request             + KindString, KindConcat, KindHTTPRequest
          │                                  + StringExpr, ConcatExpr, HTTPRequestExpr
          ▼                                          │
[ domain/pythonPreview.ts ]  ◄── parity ──► [ internal/codegen/python.go ]
  + double-quoted escaping                   + quotePythonString()
  + str(l) + str(r)                          + http_get(url) / http_post(url, body)
  + string syntax token                              │
          │                                          ▼
          ▼                                 [ internal/sandbox/runner.go ]
[ api/programClient.ts ]                     ├─ fd 3: result pipe (Py → Go)
  variables: Record<string, number | string> ├─ fd 4: http_req pipe (Py → Go)
                                             └─ fd 5: http_res pipe (Go → Py)
                                                     │
                                                     ▼
                                            [ internal/httpguard ]
                                             - HTTPS-only (configurable override)
                                             - DNS resolution + CIDR blocklist
                                             - DialContext pins validated IP
                                             - Max 3 redirects (re-validated)
                                             - Max 5 calls/run, 3s timeout
                                             - 16 KiB req body, 64 KiB resp body
                                             - Optional HTTP_ALLOWED_HOSTS & kill-switch
```

## 2. Interfaces & Contracts

### Backend — `backend/internal/program/model.go`
```go
const (
    KindString      NodeKind = "string"
    KindConcat      NodeKind = "concat"
    KindHTTPRequest NodeKind = "http_request"
)

type NodeData struct {
    // existing fields...
    Text   *string `json:"text,omitempty"`   // string literal content
    Method string  `json:"method,omitempty"` // "GET" | "POST" for http_request
    URL    *string `json:"url,omitempty"`    // optional inline URL for http_request
    Body   *string `json:"body,omitempty"`   // optional inline body for http_request (POST)
}

type StringExpr struct { Value string }
func (StringExpr) exprNode() {}

type ConcatExpr struct { Left, Right Expr }
func (ConcatExpr) exprNode() {}

type HTTPRequestExpr struct {
    Method string // "GET" | "POST"
    URL    Expr
    Body   Expr // nil for GET
}
func (HTTPRequestExpr) exprNode() {}
```

### Backend — `backend/internal/httpguard/client.go` (new package)
```go
type Config struct {
    Enabled           bool          // env: HTTP_BLOCK_ENABLED (default true)
    AllowInsecureHTTP bool          // env: HTTP_ALLOW_INSECURE_HTTP (default false)
    AllowedHosts      []string      // env: HTTP_ALLOWED_HOSTS (optional comma-separated)
    MaxRequests       int           // default 5 per run
    Timeout           time.Duration // default 3s
    MaxRequestBytes   int64         // default 16 KiB
    MaxResponseBytes  int64         // default 64 KiB
    MaxRedirects      int           // default 3
}

type Request struct {
    Method string `json:"method"`
    URL    string `json:"url"`
    Body   string `json:"body,omitempty"`
}

type Response struct {
    OK      bool   `json:"ok"`
    Body    string `json:"body,omitempty"`
    Code    string `json:"code,omitempty"`    // http_disabled | http_blocked_host | http_invalid_url | http_timeout | http_limit_exceeded | http_request_failed
    Message string `json:"message,omitempty"` // sanitized plain-language message
}

func IsBlockedIP(ip net.IP) bool
func (c *Client) Do(ctx context.Context, req Request) Response
```

### Backend — `backend/internal/sandbox/runner.go` & `harness.py`
- Add `ExtraFiles` pipes:
  - `fd 3`: structured final result JSON (`Py → Go`, unchanged).
  - `fd 4`: HTTP request JSON line (`Py → Go`).
  - `fd 5`: HTTP response JSON line (`Go → Py`).
- `harness.py` AST additions:
  - Allow `ast.Constant` with `isinstance(v, str)` and `len(v) <= 16 * 1024`.
  - Allow single-arg `str(x)`, single-arg `http_get(url)`, and two-arg `http_post(url, body)` in `ALLOWED` calls only (still rejecting keywords and arbitrary calls).
  - Reject `ast.BinOp` with `ast.Mult` when either side is a `str` at runtime (or guard in AST/runtime helper — safest: keep `ALLOWED_AST_NODES` free of `ast.JoinedStr`, `ast.FormattedValue`, `ast.Attribute`, `ast.Subscript`, and check `type` / string length limits inside safe wrappers).
  - Collect `str` values alongside `int`/`float` in `variables` JSON on `fd 3` (skipping non-finite floats and values > 64 KiB).

### Backend — `backend/cmd/server/main.go`
New optional environment variables:
- `HTTP_BLOCK_ENABLED` (default `true`)
- `HTTP_ALLOW_INSECURE_HTTP` (default `false`)
- `HTTP_ALLOWED_HOSTS` (default empty = all public hosts allowed)

### Frontend — `frontend/src/domain/` & `frontend/src/api/`
- `programModel.ts`: add `string`, `concat`, `http_request` block specs and optional `text`, `method`, `url`, `body` fields on `NodeData`.
- `pythonPreview.ts`: mirror Go's `StringExpr`, `ConcatExpr`, `HTTPRequestExpr` validation and emission verbatim; add `"string"` to `PythonTokenKind` and tokenize double-quoted strings with escapes.
- `programClient.ts`: widen `RunResult.variables` to `Record<string, number | string>` and sanitize string values safely.
- `tokens.css` & `contrast.test.ts`: add `--color-syntax-string` with WCAG 2.2 AA (`≥ 4.5:1`) contrast.

## 3. Acceptance-Criteria Traceability

| AC | Tasks | Proof |
| --- | --- | --- |
| AC-1 | T001, T002, T006 | Go + TS escaping unit tests & live round-trip |
| AC-2 | T001, T002, T004, T006 | Concat codegen & runtime tests (str+str, str+num) |
| AC-3 | T004, T005, T007 | String variables & `==`/`!=` branching + UI display |
| AC-4 | T004 | Runtime `type_error` / `non_integer_bound` sanitized tests |
| AC-5 | T003, T004, T005 | `httptest.Server` GET/POST through Go host IPC |
| AC-6 | T003 | SSRF unit tests (CIDRs, IPv6, metadata, DNS rebind, redirects) |
| AC-7 | T003, T004 | Call-count cap, timeout, body/response size cap, kill-switch |
| AC-8 | T004 | Sandbox policy tests blocking imports, f-strings, bytes, attrs |
| AC-9 | T006, T007, T008 | Go↔TS parity suite, WCAG AA contrast, keyboard & `axe-core` |

## 4. Ordered Task List

- **T001** — Extend `backend/internal/program` with `string`, `concat`, and `http_request` kinds, `NodeData` fields, AST nodes, and draft/run validation (`model.go`, `validate.go`, `validate_test.go`).
- **T002** — Extend `backend/internal/codegen/python.go` with deterministic `quotePythonString`, `ConcatExpr` (`str(l) + str(r)`), and `HTTPRequestExpr` (`http_get`/`http_post`) + tests (`python_test.go`).
- **T003** — Create `backend/internal/httpguard` SSRF-safe HTTP client (CIDR blocklist, pinned-IP `DialContext`, redirect re-validation, size/time/count caps, allowlist, kill-switch) + thorough unit tests (`client.go`, `client_test.go`).
- **T004** — Update `backend/internal/sandbox` (`runner.go`, `harness.py`, `runner_test.go`) to support `str` literals/variables, `str()`/`http_get()`/`http_post()`, bidirectional HTTP IPC pipes (`fd 4`/`fd 5`), and wire `httpguard.Config` env vars in `cmd/server/main.go`.
- **T005** — Widen `backend/internal/service` / `httpapi` `Variables` type from `map[string]float64` to `map[string]any` (strictly `float64 | string`) and verify API integration tests.
- **T006** — Extend `frontend/src/domain/` (`programModel.ts`, `guardrails.ts`, `drawflowCodec.ts`, `pythonPreview.ts`) with `string`, `concat`, `http_request` blocks, Go-parity string escaping, and `"string"` syntax token + tests.
- **T007** — Update `frontend/src/api/programClient.ts`, `styles/tokens.css`, `contrast.test.ts`, `BlockNodeCard.vue`, `CodeRunPanel.vue`, and `App.vue` for string/HTTP block inputs, string variable formatting, and WCAG 2.2 AA syntax highlighting.
- **T008** — Full verification (`backend/scripts/verify.sh` + `frontend/scripts/verify.sh`), live Go↔TS parity & `httptest` E2E verification, security review of `internal/httpguard` and `internal/sandbox`, archive report, and PR for human review.

## 5. Review Forecast & Risks

| Risk | Mitigation |
| --- | --- |
| SSRF via DNS rebinding or redirect chains | Resolve DNS once per hop in Go, verify *every* returned IP via `IsBlockedIP`, and dial the verified IP directly in `DialContext` while re-validating every redirect target (max 3 hops). |
| Sandbox deadlock on bidirectional pipes (`fd 4`/`fd 5`) | Run the HTTP bridge goroutine concurrently with stdout draining and `cmd.Wait()`; close pipes deterministically on context cancellation/timeout so Python unblocks or gets `SIGKILL`ed immediately. |
| String memory blowup (`"a" * 10**9`) | Block or cap string lengths before allocation; enforce `RLIMIT_AS` / `RLIMIT_DATA` + `64 KiB` cap on IPC strings and returned variables. |
| Always-human review paths | `backend/internal/sandbox/*` and new `backend/internal/httpguard/*` require human review before merging (`REVIEW.md`). |
