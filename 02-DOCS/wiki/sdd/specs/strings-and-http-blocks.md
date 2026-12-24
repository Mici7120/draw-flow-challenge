---
type: spec
title: Spec — String Values & Sandboxed HTTP Request Blocks
description: WHAT and WHY for Sub-spec 4 of draw-flow-challenge — string literals, concatenation, string output/comparisons, and host-mediated outbound HTTP GET/POST blocks with strict SSRF protections.
tags: [sdd, spec, strings, http, sandbox, ssrf]
timestamp: 2026-12-20T21:38:00Z
topic: sdd
slug: strings-and-http-blocks
branch: feat/strings-and-http-blocks
status: implemented
---

# Spec — String Values & Sandboxed HTTP Request Blocks

> Slug: `strings-and-http-blocks` · Status: draft (pending review & clarify) · Created: 2026-12-20
> Inherits: [constitution](../constitution.md) · Sub-spec 4 (builds on [program-model-and-execution](program-model-and-execution.md), [visual-node-editor](visual-node-editor.md), and [live-code-view-and-run-ui](live-code-view-and-run-ui.md))

## Problem & why
Programs in `draw-flow-challenge` are currently limited to numeric values (`int`/`float`) and isolated pure computation. Learners cannot build programs that greet users, format labels, compare text, or fetch live data from a public API. Adding **string values** and a **sandboxed HTTP request block** fulfills the challenge's core stretch goals while preserving the repository's safety guarantees.

## Cost of not building it
Visual programs remain unable to express text output, simple text manipulation, or real-world API requests (e.g., fetching JSON text from a public endpoint and printing it).

## Goals
- Add **string literals** (`string` block), **string concatenation** (`concat` block), and string support in `assign`, `variable`, `output`, and `if_else` comparisons.
- Add a **sandboxed HTTP request block** (`http_request`) supporting `GET` and `POST` against public `https://` URLs with strict host-mediated **SSRF protection**, timeouts, and size caps.
- Keep **live Python 3.12 preview parity** verbatim between the Go backend (`codegen/python.go`) and the TypeScript preview mirror (`pythonPreview.ts`), including syntax highlighting for string tokens.
- Preserve **WCAG 2.2 AA contrast**, full keyboard & mouse operability, and sanitized error messages free of stack traces, host paths, or raw network internals.

## Non-goals / out of scope
- **Direct Python networking** — `socket`, `urllib`, `http.client`, `requests`, and `import` remain 100% blocked in `harness.py`.
- **Full JSON parser / object types / lists / dicts** — HTTP responses are returned as strings in v1 (no attribute access, indexing, or dot-notation blocks).
- **Custom HTTP headers, cookies, auth tokens, or file uploads** — prevents accidental credential leakage or header injection in the first iteration.
- **F-strings, regex, slicing, or string multiplication** (`"a" * 1000000`) — keeps the AST allowlist minimal and protects against memory exhaustion.
- **Other HTTP methods** (`PUT`, `PATCH`, `DELETE`, `HEAD`) or **non-HTTPS schemes** (except optional test/local override flag).
- **Second target language** (e.g., JavaScript codegen) — deferred to a separate sub-spec.

## Users & context
- **Programming learner:** Builds programs that combine text (e.g., `"Hello, " + name`), compare string values, and safely fetch public text/JSON responses using `GET`/`POST`.
- **Challenge evaluator / security reviewer:** Verifies that adding strings and HTTP requests does **not** weaken the Python sandbox, does **not** allow SSRF against localhost/private/cloud-metadata IPs, and keeps exact Go↔TS codegen parity.

## What the user can do
Any learner in the workspace can:
- Place a **String** block (`string`) and enter text inline (escaped safely when generating Python).
- Place a **Concat** block (`concat`) to join two expressions into a string (`str(left) + str(right)`).
- Store strings in **Assign** variables, read them with **Variable**, print them with **Output**, and compare them with **If / Else** (`==`, `!=`, `<`, `<=`, `>`, `>=`).
- Place an **HTTP Request** block (`http_request`), select `GET` or `POST`, supply a URL expression (or inline URL), optionally connect/enter a `body` for `POST`, and connect its `value` output (or chain it as a value expression) to `assign` or `output`.
- Inspect live syntax-highlighted Python 3.12 code including string literals (with WCAG 2.2 AA contrast) and readable `http_get(...)` / `http_post(...)` calls.
- Run the draft and view both **numeric and string variables** in the **Variables** panel.

No user is allowed to:
- Target loopback, private, link-local, cloud-metadata, multicast, or unspecified IPs (including via DNS rebinding or HTTP redirects).
- Use `file://`, `ftp://`, `data://`, or unapproved schemes.
- Exceed per-run HTTP request count, per-request timeout, or payload/response size limits.
- Execute raw Python `import`, `socket`, `eval`, `exec`, or arbitrary string formatting inside the sandbox.

## What result they get
- **String example:** `greeting = "Hello, " + "World"` → `print(greeting)`
  - Generated Python:
    ```python
    greeting = str("Hello, ") + str("World")
    print(greeting)
    ```
  - Output: `Hello, World`
  - Variables: `greeting = "Hello, World"`
- **HTTP GET example:** `resp = http_get("https://example.com/hello.txt")` → `print(resp)`
  - Generated Python:
    ```python
    resp = http_get("https://example.com/hello.txt")
    print(resp)
    ```
  - Output: response body (truncated at `64 KiB` if larger, with truncation notice).
- **HTTP POST example:** `resp = http_post("https://example.com/echo", "hi")`
  - Generated Python:
    ```python
    resp = http_post("https://example.com/echo", "hi")
    ```
- **Blocked SSRF example:** `http_get("http://169.254.169.254/latest/meta-data/")`
  - Status: `Runtime error`
  - Error code: `http_blocked_host`
  - Safe message: `"HTTP request blocked: destination host or address is not allowed"`

## What it must respect
- **Sandboxed Python execution** ([constitution.md](../constitution.md) principle 13): Python subprocess stays `python3 -I -S` with empty `Env`, `RLIMIT_FSIZE = (0, 0)`, memory cap, and zero `import` / `socket` access. Outbound HTTP happens **exclusively** in the Go host process via a validated `net/http` client.
- **SSRF Defense-in-Depth:**
  - Scheme must be `https` (unless `HTTP_ALLOW_INSECURE_HTTP=true` is explicitly set for local/test environments).
  - Resolve DNS in Go and reject **all** resolved IPs matching loopback (`127.0.0.0/8`, `::1`), RFC 1918 private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), CGNAT (`100.64.0.0/10`), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`), unique local IPv6 (`fc00::/7`), multicast, or unspecified (`0.0.0.0/8`, `::`).
  - Dial the **validated IP directly** inside a custom `DialContext` (preventing DNS rebinding / TOCTOU).
  - Re-validate every redirect hop (max **3 redirects**).
  - Optional `HTTP_ALLOWED_HOSTS` allowlist (comma-separated exact hostnames or suffixes) and `HTTP_BLOCK_ENABLED` kill-switch.
- **Resource & Performance Budgets:**
  - Max string literal length: **16 KiB**; max runtime string size / HTTP response body: **64 KiB**.
  - Max HTTP request body (`POST`): **16 KiB**.
  - Max HTTP calls per program execution: **5**.
  - Per-request HTTP timeout: **3 s** (still bounded by overall `RUN_TIMEOUT`, default `5 s`).
  - Live preview still completes in `≤ 150 ms` for up to `100` nodes.
- **API Backward Compatibility:**
  - `RunResult.variables` widens from `Record<string, number>` to `Record<string, number | string>` (existing numeric-only programs produce identical JSON).
- **Accessibility & UI:**
  - String literal syntax token meets WCAG 2.2 AA (`≥ 4.5:1` contrast), verified in `contrast.test.ts`.
  - New palette blocks (`String`, `Concat`, `HTTP Request`) work with both mouse drag-and-drop and keyboard placement/wiring.

## How it proves it
- Go unit tests covering:
  - String validation, escaping (quotes, backslashes, newlines, unicode, control chars), and codegen.
  - `http_request` validation (invalid method, missing URL, body on GET handling) and codegen.
  - SSRF guard unit tests blocking localhost, `127.0.0.1`, `::1`, `10.x`, `172.16.x`, `192.168.x`, `169.254.169.254`, `0.0.0.0`, `fc00::1`, DNS-rebinding mock, redirect-to-private-IP, >3 redirects, oversized body/response, and >5 calls per run.
  - Sandbox harness tests verifying `import socket`/`import urllib`, f-strings, bytes, string multiplication DoS, and raw attribute access remain rejected with `sandbox_policy_violation`.
- Frontend unit & accessibility tests covering:
  - Go↔TS preview parity for `string`, `concat`, and `http_request` blocks.
  - String token syntax highlighting & WCAG 2.2 AA contrast math in `contrast.test.ts`.
  - `RunResult` sanitization accepting `number | string` variables and rejecting nested objects/booleans/arrays.
  - Keyboard authoring & `axe-core` audit (`0` violations).
- Persistent verification record under `02-DOCS/wiki/sdd/verifications/strings-and-http-blocks-<date>.md`.

## Acceptance criteria
- **AC-1 (String literal & escaping):** Given a `string` block containing quotes, backslashes, newlines, or unicode, When previewed or run, Then Go and TS emit identical valid Python string literals and execution prints the exact text.
- **AC-2 (String concatenation & mixed types):** Given a `concat` block wired to two strings or a string and a number, When executed, Then it returns the concatenated string cleanly via `str(left) + str(right)`.
- **AC-3 (String variables & comparisons):** Given a program assigning a string to a variable and comparing it with `==` or `!=` in `if_else`, When executed, Then the branch evaluates correctly and `RunResult.variables` returns the string value.
- **AC-4 (Mismatched type safety):** Given a program performing invalid mixed operations (e.g., `math` `+` on a string and a number, or `<` between a string and a number, or non-integer `for` bound), When executed, Then it returns a sanitized `runtime_error` (`type_error` / `non_integer_bound`) with no raw traceback.
- **AC-5 (HTTP GET & POST success via Go host):** Given a valid `http_request` block targeting an allowed public HTTPS endpoint (or local test server when `HTTP_ALLOW_INSECURE_HTTP=true` in unit tests), When executed, Then Go performs the request and returns the UTF-8 response body as a string to the sandboxed Python program.
- **AC-6 (SSRF & redirect blocking):** Given an `http_request` targeting any private, loopback, link-local, metadata, multicast, or unspecified IP — directly or via HTTP redirect — When executed, Then Go refuses the request and returns `runtime_error` with `code: "http_blocked_host"` without dialing the blocked address.
- **AC-7 (HTTP limits & kill-switch):** Given a program issuing >5 requests, exceeding the `3 s` request timeout, exceeding `16 KiB` POST body / `64 KiB` response body, or running with `HTTP_BLOCK_ENABLED=false`, When executed, Then Go returns a sanitized error (`http_limit_exceeded`, `http_timeout`, or `http_disabled`).
- **AC-8 (Sandbox integrity preserved):** Given crafted Python attempting `import socket`, `import urllib`, f-strings, bytes literals, attribute access, or string multiplication (`"x" * 10**9`), When submitted to the sandbox harness, Then execution is rejected with `sandbox_policy_violation`.
- **AC-9 (Go↔TS parity & WCAG 2.2 AA UI):** Given graphs containing `string`, `concat`, and `http_request` blocks, When previewed in the editor, Then Python matches Go `codegen` verbatim, string tokens pass WCAG 2.2 AA contrast, new blocks are keyboard-operable, and `axe-core` reports `0` violations.

## Points to clarify
- **suposición tomada** — `HTTP_BLOCK_ENABLED` defaults to **`true`** with strict SSRF protection always active, and `HTTP_ALLOW_INSECURE_HTTP` defaults to **`false`** (`https://` only). *Alternativa:* default `HTTP_BLOCK_ENABLED=false` (explicit opt-in) for maximum safety on public deployments.
- **suposición tomada** — `http_request` is modeled as a **value** block (`value` output; inputs: `url`, optional `body` for `POST`), matching `math` and `variable` so it plugs directly into `assign` or `output`. *Alternativa:* make it a statement block with a `target_var` field.
- **suposición tomada** — `concat` wraps operands in `str(...)` (`str(left) + str(right)`) so learners can naturally join `"Score: "` with a numeric variable `score` without a separate conversion block.
- **decisión diferida** — JSON field extraction blocks (`json_get`), custom headers/auth, `PUT`/`DELETE`, and a second target language (JavaScript) remain out of scope for Sub-spec 4.
