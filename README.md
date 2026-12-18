# draw-flow-challenge

A full-stack visual node editor for learning programming concepts through directed flow graphs. Build programs with blocks using mouse or keyboard, inspect the live generated **Python 3.12** code, persist programs in **Dgraph**, and run them safely inside an isolated server-side Python sandbox.

This repository implements Parts 1–3 of the original DrawFlow visual node editor coding challenge (node editor, live code visualization and execution, and Go/Chi/Dgraph REST API).

## Features

- **Visual Node Editor (`frontend/`)** — Built with Vue 3, TypeScript (strict), Vite, and [DrawFlow](https://github.com/jerosoler/Drawflow).
  - Drag-and-drop or keyboard-driven placement and wiring for 9 block kinds across flow, statement, and value categories.
  - Live wiring guardrails enforcing port families (`flow` vs. `value`), single-connection inputs, and cycle/invalid-edge feedback.
  - Save, update, duplicate (`Save As New`), and load programs via the Saved Programs drawer with unsaved-change tracking and discard confirmation.
  - WCAG 2.2 AA contrast tokens, visible focus indicators, screen-reader status announcements, focus-trapped dialogs, and full keyboard operability.
- **Live Code View & Run UI** — Dockable **Code & Run** panel (automatically swaps cleanly on viewports narrower than 1280 px).
  - Client-side pure TypeScript preview mirroring the backend Go validator and Python 3.12 code generator verbatim, with syntax highlighting and copy-to-clipboard.
  - Block-linked validation issues that jump focus straight to the offending block on the canvas and highlight it.
  - Draft execution against the Go API showing status badges (`Succeeded`, `Timed out`, `Resource limit reached`, `Runtime error`), an `Outdated` indicator after edits, captured stdout (with truncation notices), sorted final numeric variables, and sanitized error messages.
- **REST API & Sandboxed Execution (`backend/`)** — Built with Go 1.24, `chi/v5`, `dgraph-io/dgo/v2`, and Python 3.12.
  - Strict graph validation (up to 100 nodes, single `start` block, no floating blocks, no cycles, reserved/builtin identifier blocking, expression complexity cap).
  - Deterministic AST-to-Python 3.12 code generation (`codegen`).
  - Parameterized DQL queries/mutations against Dgraph with automatic schema application on startup.
  - Isolated Python subprocess runner with AST allowlisting, zero-file-write and memory `rlimit` caps, empty environment, process-group timeout kills, and bounded output capture.

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | Vue 3.5, TypeScript 5.8 (`strict`), Vite 6.2, DrawFlow 0.0.60 (`pnpm`, Node 22) |
| Frontend QA | Vitest 3.1, `@testing-library/vue`, `axe-core`, ESLint 9, Prettier 3.5 |
| Backend | Go 1.24, `go-chi/chi/v5`, `dgraph-io/dgo/v2`, `google/uuid` |
| Database | Dgraph (`dgraph/standalone:v24.0.5`) via Docker Compose |
| Execution Runtime | Python 3.12 (isolated subprocess with embedded `harness.py`) |

## Project Layout

```text
draw-flow-challenge/
├── backend/
│   ├── cmd/server/              # HTTP server entrypoint and env configuration
│   ├── internal/
│   │   ├── codegen/             # Validated AST → Python 3.12 code generator
│   │   ├── httpapi/             # Chi router, JSON decoding, error envelopes
│   │   ├── program/             # Graph/AST model and draft/run validators
│   │   ├── sandbox/             # Isolated subprocess runner & embedded harness.py
│   │   ├── service/             # ProgramService orchestration
│   │   └── store/               # ProgramStore interface, Dgraph & in-memory stores
│   └── scripts/verify.sh        # gofmt, go vet, build, test -race, >=80% coverage gate
├── frontend/
│   ├── src/
│   │   ├── api/                 # REST client & RunResult sanitization
│   │   ├── canvas/              # DrawFlow adapter seam
│   │   ├── components/          # Toolbar, palette, canvas, Code & Run panel, dialogs
│   │   ├── domain/              # Block catalog, codec, guardrails, Python preview mirror
│   │   ├── state/               # useEditorWorkspace composable
│   │   └── styles/              # Design tokens, base styles, WCAG contrast tests
│   └── scripts/verify.sh        # Prettier, ESLint, vue-tsc, Vitest coverage, Vite build
├── 02-DOCS/wiki/                # SDD specs, plans, decisions, verifications, archive
├── docker-compose.yml           # Local Dgraph standalone service
└── REVIEW.md                    # Code review guidelines & always-human paths
```

## Supported Blocks

Programs execute sequentially starting from a single **Start** block (`start`) connected through `flow` ports (`next`, `body`, `then`, `else` → `in`). Value expressions connect from `value` outputs into `value` inputs, or accept inline numeric literals where applicable.

| Block | Kind | Category | Inputs | Outputs | Python 3.12 Equivalent |
|-------|------|----------|--------|---------|------------------------|
| Start | `start` | flow | — | `next` | Program entry point |
| Code Block | `code_block` | flow | `in` | `body`, `next` | Groups sequential statements |
| If / Else | `if_else` | flow | `in`, `left`, `right` | `then`, `else`, `next` | `if <l> <op> <r>:` / `else:` (`==`, `!=`, `<`, `<=`, `>`, `>=`) |
| For | `for` | flow | `in`, `from`, `to` | `body`, `next` | `for <var> in range(<from>, <to> + 1):` (inclusive integers) |
| Assign | `assign` | statement | `in`, `value` | `next` | `<var> = <expr>` |
| Output | `output` | statement | `in`, `value` | `next` | `print(<expr>)` |
| Number | `number` | value | — | `value` | Finite numeric literal |
| Variable | `variable` | value | — | `value` | Validated identifier reference |
| Math | `math` | value | `left`, `right` | `value` | `<left> <op> <right>` (`+`, `-`, `*`, `/`) |

Limits enforced by both the backend validator and the frontend preview mirror:
- Up to **100 nodes** per program (`MAX_NODES = 100`)
- Program name up to **120 characters** (trimmed, non-blank)
- Expanded expression complexity capped at **1,000 nodes**
- Variable names must match `^[A-Za-z_][A-Za-z0-9_]*$`, cannot start with `__`, and cannot match Python keywords or blocked builtins/modules (`os`, `subprocess`, `socket`, `sys`, `open`, `eval`, `exec`, `print`, `range`, etc.)

## Quick Start

### Prerequisites

- Docker & Docker Compose (for Dgraph)
- Go 1.24+
- Python 3.12+ (or another `python3` binary configured via `PYTHON_BIN`)
- Node.js 22+ and `pnpm`

### 1. Start Dgraph

```bash
docker compose up -d
```

Dgraph exposes HTTP on `http://localhost:8080` and gRPC on `localhost:9080`. The backend automatically applies the `Program` schema on startup.

### 2. Start the Backend API

```bash
cd backend
go run ./cmd/server
```

The API listens on `http://localhost:8081` by default. Verify with:

```bash
curl http://localhost:8081/healthz
# {"status":"ok"}
```

### 3. Start the Frontend Dev Server

```bash
cd frontend
pnpm install
pnpm dev
```

Open `http://localhost:5173`. Vite proxies `/api` and `/healthz` requests to `http://localhost:8081` (configurable via `VITE_API_TARGET`).

## Configuration

### Backend (`backend/cmd/server/main.go`)

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `8081` | HTTP server listen port |
| `DGRAPH_ADDR` | `localhost:9080` | Dgraph Alpha gRPC address |
| `PYTHON_BIN` | `python3` | Python executable used by the sandbox runner |
| `RUN_TIMEOUT` | `5s` | Per-execution wall-clock timeout (Go duration) |
| `RUN_MEMORY_MB` | `128` | Subprocess memory limit in MiB (`RLIMIT_AS` / `RLIMIT_DATA`) |

### Frontend (`frontend/vite.config.ts`)

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_TARGET` | `http://localhost:8081` | Backend origin for Vite dev proxy (`/api`, `/healthz`) |

## REST API Reference

Request bodies are capped at **1 MiB** and decoded strictly (`DisallowUnknownFields`, single JSON object).

| Method | Path | Description | Success Status |
|--------|------|-------------|----------------|
| `GET` | `/healthz` | Liveness check (`{"status":"ok"}`) | `200 OK` |
| `POST` | `/api/v1/programs` | Validate draft invariants and create a saved program (`{ name, graph }`) | `201 Created` (`Location` header) |
| `GET` | `/api/v1/programs` | List saved program summaries ordered by `updated_at` descending (`{ programs: [...] }`) | `200 OK` |
| `GET` | `/api/v1/programs/{id}` | Retrieve a saved program including its full `graph` | `200 OK` |
| `PUT` | `/api/v1/programs/{id}` | Update an existing saved program in place (`{ name, graph }`) | `200 OK` |
| `POST` | `/api/v1/programs/run` | Validate, compile, and run an unsaved draft (`{ graph }`) | `200 OK` |
| `POST` | `/api/v1/programs/{id}/run` | Load a saved program and run it without modifying storage | `200 OK` |

### `RunResult` Response

```json
{
  "status": "succeeded",
  "python_code": "x = 2 + 3\nprint(x)",
  "output": "5",
  "output_truncated": false,
  "variables": {
    "x": 5
  }
}
```

Possible `status` values: `succeeded`, `runtime_error`, `timeout`, `resource_limit`. When execution fails inside the sandbox, `error` contains `{ "code": "...", "message": "..." }` (never raw tracebacks or host paths).

### Error Envelope

All `4xx`/`5xx` API errors return a consistent JSON shape:

```json
{
  "error": {
    "code": "validation_error",
    "message": "block assign-1: invalid or reserved variable name \"os\"",
    "details": [
      {
        "block_id": "assign-1",
        "code": "invalid_identifier",
        "message": "invalid or reserved variable name \"os\""
      }
    ]
  }
}
```

Common error codes: `invalid_request` (`400`), `not_found` (`404`), `method_not_allowed` (`405`), `validation_error` (`422`), `sandbox_policy_violation` (`422`), `internal_error` (`500`).

## Sandbox Security Model

Generated Python runs inside `backend/internal/sandbox/runner.go` via the embedded `harness.py`:

1. **Isolated Python invocation** — Launched with `python3 -I -S` in a fresh temporary directory, an empty environment (`Env: []`), and `stderr` discarded.
2. **Fail-closed resource limits** — Applies `RLIMIT_FSIZE = (0, 0)` (no file writes) and memory limits (`RLIMIT_AS` / `RLIMIT_DATA`, default 128 MiB) *before* reading stdin or parsing AST.
3. **Strict AST allowlist** — Permits only numeric literals (no booleans/strings), validated variable names, assignments, `+ - * /` math, single comparisons, `if`/`else`, `for ... in range(start, stop)`, `pass`, and single-argument `print(...)`. Blocks all imports, lambdas, comprehensions, attribute access, and disallowed builtins/dunders.
4. **Restricted runtime globals** — `exec` runs with only wrapped `_safe_print` and `_safe_range` (enforcing integer bounds) in `__builtins__`.
5. **Bounded time & output** — Executes in its own process group (`Setpgid: true`) killed with `SIGKILL` on timeout/cancellation; stdout is capped at **64 KiB** or **1,000 lines** with excess drained safely.
6. **Sanitized reporting** — Structured outcomes travel back over a dedicated pipe (`fd 3`), keeping program stdout separate from error/variable metadata. Non-finite results (`NaN`/`Inf`) and overflows return sanitized error codes.

## Keyboard Shortcuts

Canvas shortcuts stay inactive while typing inside a block or program name field (press `?` in the app to open the live reference dialog):

| Shortcut | Action |
|----------|--------|
| `Tab` / `Shift+Tab` | Move focus across toolbar, palette, blocks, and fields |
| `]` / `[` | Cycle focus to the next or previous block on the canvas |
| `Arrow keys` | Nudge focused block by 16 px |
| `Shift + Arrow keys` | Nudge focused block by 48 px |
| `C` | Open Connect & Disconnect Ports dialog for the focused block |
| `Delete` / `Backspace` | Delete the focused block and its attached wires |
| `Ctrl/Cmd + Enter` | Run the current program draft (also works inside fields) |
| `Ctrl/Cmd + J` | Toggle the Code & Run panel |
| `Ctrl/Cmd + S` | Save the current program |
| `Ctrl/Cmd + O` | Toggle the Saved Programs drawer |
| `?` | Open or close the keyboard shortcuts reference |
| `Escape` | Close an open dialog or drawer and return focus |

## Verification & Testing

Both workspaces ship single-command verification gates matching the repository's Definition of Done:

```bash
# Backend: gofmt, go vet, go build, go test -race -cover (>= 80% per core package),
# plus optional staticcheck, golangci-lint, and govulncheck when installed
cd backend && ./scripts/verify.sh

# Frontend: Prettier check, ESLint (zero warnings), vue-tsc strict typecheck,
# Vitest + coverage (including axe-core & WCAG contrast tests), Vite build
cd frontend && ./scripts/verify.sh
```

Individual frontend scripts in `frontend/package.json`: `dev`, `build`, `preview`, `typecheck`, `lint`, `format`, `format:check`, `test`, `test:coverage`.

## Documentation

Full architectural specs, plans, verification receipts, reviews, and decisions live under [`02-DOCS/wiki/`](02-DOCS/wiki/index.md):

- [Project Constitution](02-DOCS/wiki/sdd/constitution.md) — non-negotiable stack, quality, security, and accessibility principles
- [Decisions Log](02-DOCS/wiki/sdd/decisions.md) — stack, security, and design rationale
- [Code Review Guide](REVIEW.md) — blocker classes and always-human review paths
- Sub-specs & final reports:
  1. [Program model, persistence & sandboxed execution](02-DOCS/wiki/sdd/specs/program-model-and-execution.md) · [Final report](02-DOCS/wiki/sdd/archive/program-model-and-execution/final-report.md)
  2. [Visual node editor](02-DOCS/wiki/sdd/specs/visual-node-editor.md) · [Final report](02-DOCS/wiki/sdd/archive/visual-node-editor/final-report.md)
  3. [Live code view & run UI](02-DOCS/wiki/sdd/specs/live-code-view-and-run-ui.md) · [Final report](02-DOCS/wiki/sdd/archive/live-code-view-and-run-ui/final-report.md)

## Contributing Workflow

Per [`02-DOCS/wiki/sdd/constitution.md`](02-DOCS/wiki/sdd/constitution.md):

- Work on a branch off `main` and merge via pull request (`main` is closed to direct commits/pushes).
- Format commits with gitmoji + Conventional Commits (e.g., `✨ feat(editor): add if-else node`).
- Do not commit secrets, tokens, or `.env` files.
- Keep commits authored solely by the configured human git user (no AI `Co-Authored-By` trailers).
- Changes to `backend/**/sandbox/**`, database schema, harness config, constitution, or `REVIEW.md` require explicit human review.
