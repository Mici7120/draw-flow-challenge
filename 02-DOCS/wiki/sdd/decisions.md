# SDD Decisions Log (append-only)

> One entry per significant architectural or workflow decision. Never edit or delete past entries; supersede by appending.

---

## D-0001 — Frontend stack and quality bar
- **date:** 2026-11-27
- **context:** `README.md` specifies Vue.js + DrawFlow for the visual editor and Go + chi + Dgraph for the backend, without pinning Vue version, TypeScript, package manager, or test thresholds.
- **options considered:**
  1. Vue 3 + TypeScript + Vite + `pnpm`, strict lint/types, ≥ 80% coverage on core AST/API logic.
  2. Vue 3 + TypeScript + Vite + `npm`, strict lint/types, no fixed coverage floor.
  3. Vue 3 + JavaScript + Vite + `npm`, basic lint and smoke tests.
- **decision:** Option 1 — Vue 3 + TypeScript + Vite + `pnpm`, strict lint/types, and ≥ 80% line coverage on AST conversion, Python codegen, sandbox runner, and REST API handler packages.
- **why:** Strong typing catches AST graph schema mismatches early; `pnpm` is fast and preinstalled; an 80% floor protects the core compiler and API surface without forcing brittle UI snapshot tests.
- **supersedes:** none

---

## D-0002 — Python execution sandbox baseline
- **date:** 2026-11-27
- **context:** The Go backend evaluates user-authored Python code generated from visual nodes, which is an untrusted code execution surface.
- **options considered:**
  1. Isolated Python subprocess with strict timeout, memory cap, disabled network/filesystem writes, and an AST allowlist.
  2. Dedicated Docker container per execution with resource limits.
  3. Unsandboxed local Python subprocess with timeout only.
- **decision:** Option 1 — Isolated subprocess + resource caps + AST allowlist.
- **why:** Provides defense-in-depth (static AST allowlist + runtime isolation and limits) while staying fast and easy to run in both local dev and CI without requiring Docker-in-Docker.
- **supersedes:** none

---

## D-0003 — Cloud environment auto-sync scope
- **date:** 2026-11-27
- **context:** `.rsc/` and managed skill symlinks are gitignored, so fresh clones and cloud VMs need `rsc sync` at the exact `catalogVersion` pinned in `.rsc.json`.
- **options considered:**
  1. Repo-scoped `.agents/environment.json` shared via PR.
  2. Project-scoped `/home/antigravity/env-setup.sh` for this cloud project only.
  3. Manual sync per session (no script).
- **decision:** Option 1 — Repo-scoped `.agents/environment.json` running `npx --yes @ericrisco/rsc@<catalogVersion> sync`.
- **why:** Versioned in git so every collaborator and fresh cloud VM gets the exact pinned harness version automatically without drifting to `@latest`.
- **supersedes:** none

---

## D-0004 — Three-sub-spec decomposition and Sub-spec 1 contract shape
- **date:** 2026-11-28
- **context:** `README.md` describes three connected subsystems (visual node editor, live code/run view, and backend persistence + Python evaluation) plus optional stretch goals (`string`, HTTP requests, extra languages).
- **options considered:**
  1. Decompose into 3 sequential sub-specs starting with Sub-spec 1 (`program-model-and-execution`), using a validated visual program contract with permissive draft saving and strict validation on run; defer optional extras and delete out of v1.
  2. Single unified MVP spec covering all three parts in one pass.
  3. Opaque visual program save with direct raw-Python execution.
- **decision:** Option 1 — 3 sequential sub-specs, starting with `02-DOCS/wiki/sdd/specs/program-model-and-execution.md` (Approach 1: validated visual program contract, permissive draft save, strict validated run, explicit Output/Print + final variables, inclusive `for`, 6 numeric comparisons, create+update save, single shared workspace).
- **why:** Prevents oversized specs with hidden contradictions, keeps one source of truth between visual blocks and executed Python, avoids exposing learners to raw syntax tracebacks, and narrows the sandbox attack surface.
- **supersedes:** none

---

## D-0005 — Sub-spec 1 backend architecture, REST run error semantics, and sandbox variable capture
- **date:** 2026-11-28
- **context:** Planning `02-DOCS/wiki/sdd/plans/program-model-and-execution.md` required settling how the Go backend separates graph validation, Python codegen, sandbox execution, and Dgraph persistence, how runtime execution errors return partial stdout + generated Python, and how final variable values are extracted safely from the Python subprocess.
- **options considered:**
  1. Modular Go packages (`internal/program`, `internal/codegen`, `internal/sandbox`, `internal/store`, `internal/service`, `internal/httpapi`, `cmd/server`); normalized `Graph` AST decoupled from DrawFlow UI format; `200 OK` structured `RunResult` for post-start execution outcomes (`succeeded`, `runtime_error`, `timeout`, `resource_limit` — carrying `python_code`, partial `output`, `output_truncated`, and `error: { code, message }`) vs `400`/`404`/`422` `{ error }` envelope for malformed, missing, validation-failed, or pre-execution `sandbox_policy_violation` requests; dedicated fd-3 pipe for final variable JSON capture alongside static Python AST allowlist + isolated `python3 -I -S` subprocess.
  2. Returning `400`/`500` on runtime errors without `python_code` or partial stdout, and parsing final variables from a sentinel printed to stdout.
- **decision:** Option 1 — clean layered packages, normalized `Graph` contract, `200 OK` `RunResult` for post-start execution outcomes (`runtime_error`, `timeout`, `resource_limit`) and `422` `{ error }` for pre-execution validation or `sandbox_policy_violation`, plus a dedicated fd-3 pipe for final variables.
- **why:** Satisfies `spec §What result they get` (always returning generated Python and partial output on runtime/timeout failures), prevents user `print()` output from spoofing variable capture, decouples backend AST validation from frontend DrawFlow layout details, and allows parallel implementation and ≥ 80% unit coverage per package.
- **supersedes:** none

---

## D-0006 — Land Sub-spec 1 via PR awaiting human review (no self-merge)
- **date:** 2026-11-28
- **context:** `feat/program-model-and-execution` passed closing verification (`r2`, commit `335451c`) and closing review (`APPROVE`), with `rsc risk --base main` classifying the branch as Tier 1. However, the branch touches `REVIEW.md` always-human paths (`backend/internal/sandbox/*`, `backend/internal/store/dgraph.go`, `.rsc.json`), exceeds the 400-line review budget, and stacks on PR #5 (`chore/sdd-init`).
- **options considered:**
  1. Open PR against `main` (noting `Depends on: #5`) and leave it open for human review without self-merging.
  2. Self-merge the PR automatically under autopilot because `rsc risk` is Tier 1.
- **decision:** Option 1 — open PR and leave open for human review.
- **why:** Respects `REVIEW.md`'s always-human paths for sandbox/Dgraph/harness changes, respects `config.yaml`'s `ask-on-risk` delivery strategy above the 400-line budget, and gives the human owner final sign-off on the greenfield backend architecture.
- **supersedes:** none

---

## D-0007 — Sub-spec 2 (`visual-node-editor`) contract approach and interaction boundaries
- **date:** 2026-12-17
- **context:** Sub-spec 2 defines the interactive visual node editor and program save/load workspace on top of Sub-spec 1's canonical program contract while keeping Sub-spec 3 (Live Code View & Run UI) cleanly decoupled.
- **options considered:**
  1. Approach 1 — Unified direct-manipulation canvas with inline block editing, 100% mouse-free keyboard authoring + keyboard port-wiring mode, collapsible Saved Programs drawer, starter `Start` block + unsaved-changes confirmation, `Save` + `Save As New`, live port/100-block guardrails, and Undo/Redo + Copy/Paste deferred out of v1.
  2. Approach 2 — Minimal read-only canvas blocks with a dedicated side Inspector panel for editing fields and connections.
  3. Approach 3 — Mouse-first visual canvas paired with a separate keyboard-only outline editor mode.
- **decision:** Option 1 — Approach 1 (direct-manipulation canvas with inline editing, unified mouse+keyboard parity, and collapsible Saved Programs drawer), keeping Stage 2 gated and running Stages 3–5 in autopilot after spec approval and `clarify`.
- **why:** Preserves direct manipulation for learners without eye-jumping, avoids dual-model divergence between mouse and keyboard users, leaves clean horizontal space for Sub-spec 3's Live Python & Output panel, and aligns live guardrails with Sub-spec 1's permissive draft save contract.
- **supersedes:** none

---

## D-0008 — Sub-spec 2 frontend architecture seam (canonical Graph single source of truth + DrawFlow adapter + Vite API proxy)
- **date:** 2026-12-17
- **context:** Planning `02-DOCS/wiki/sdd/plans/visual-node-editor.md` required deciding whether DrawFlow's internal DOM/numeric-ID graph or Sub-spec 1's canonical `Graph` is the frontend's source of truth, and how local development connects `frontend/` to `backend/` without unnecessary cross-workspace churn.
- **options considered:**
  1. Canonical `Graph` inside `useEditorWorkspace` as single source of truth, paired with a pure TypeScript `src/domain/` layer (`programModel`, `guardrails`, `drawflowCodec`), a thin `DrawflowAdapter` wrapping `jerosoler/Drawflow`, and Vite `/api` proxy (`http://localhost:8080`) keeping `backend/` untouched in Sub-spec 2.
  2. Treat DrawFlow's `export()` JSON directly as the workspace state and convert on Save, adding CORS middleware to `backend/`.
- **decision:** Option 1 — canonical `Graph` single source of truth + pure `src/domain/` codec & guardrails + `DrawflowAdapter` + Vite `/api` dev proxy.
- **why:** Guarantees lossless round-trips with Sub-spec 1, enforces identical live guardrails across both mouse and 100% keyboard port-wiring flows, makes `>= 80%` unit coverage on graph conversion fast and deterministic, prepares a clean reactive `graph` seam for Sub-spec 3's live Python preview, and keeps `backend/` untouched during Sub-spec 2.
- **supersedes:** none

---

## D-0009 — Land Sub-spec 2 via PR awaiting human review (no self-merge) & Vite proxy default `:8081`
- **date:** 2026-12-17
- **context:** `feat/visual-node-editor` passed closing verification (`r2`, commit `d9e0b9f`, 10 files / 46 tests, 94.98% domain line coverage, 0 `axe-core` violations, live Sub-spec 1 save/reload/run round-trip green, `backend/` untouched) and Round 2 whole-branch closing review (`APPROVE`, 0 findings). During Stage 5 pre-closing verification, Vite's default `/api` proxy target was also aligned from `:8080` to `:8081` to match `backend/cmd/server/main.go`. `rsc risk --base origin/main` classifies the branch as Tier 1 with zero `REVIEW.md` always-human paths, but the greenfield `frontend/` workspace exceeds the 400-line / 12-file PR review budget.
- **options considered:**
  1. Open Pull Request against `main` and leave it open for human review without self-merging.
  2. Self-merge the PR automatically under autopilot because `rsc risk` is Tier 1.
- **decision:** Option 1 — open PR on `feat/visual-node-editor` against `main` and leave open for human review.
- **why:** Respects `02-DOCS/wiki/sdd/config.yaml`'s `ask-on-risk` delivery strategy above the 400-line / 12-file review budget and gives the human owner final sign-off on the greenfield Vue 3 + DrawFlow frontend before starting Sub-spec 3.
- **supersedes:** none

---

## D-0010 — Sub-spec 3 (`live-code-view-and-run-ui`) contract approach and interaction boundaries
- **date:** 2026-12-18
- **context:** After merging PR #7 (`visual-node-editor`, `4b63fea`), Sub-spec 3 completes README Part 2 by adding live Python 3.12 visualization, execution, output/variables display, and block-linked validation feedback on top of Sub-specs 1 and 2.
- **options considered:**
  1. Approach 1 — Integrated right-side **Code & Run** panel starting open on desktop (swapping cleanly with Saved Programs on narrow viewports), live read-only syntax-highlighted Python guaranteed to match Sub-spec 1 verbatim (`≤ 150 ms`), plain-language block-linked validation checklist on incomplete drafts (click-to-focus/highlight), Copy code with fallback, draft-only `Run` without auto-saving, Outdated badge on post-run edits, and full WCAG 2.2 AA keyboard parity.
  2. Approach 2 — On-demand preview only (`Check Code` / `Run`).
  3. Approach 3 — Full-width tab switch between Canvas and Code & Run.
- **decision:** Option 1 — Approach 1 (integrated right-side Live Code & Run panel with instant parity preview and draft-only execution), keeping Stage 2 gated pending `clarify` and explicit user approval of the spec.
- **why:** Preserves continuous cause-and-effect feedback between visual blocks and real Python 3.12, avoids overwriting saved programs while experimenting, guides learners directly to broken blocks, and completes the challenge requirements cleanly without scope creep.
- **supersedes:** none

---

## D-0011 — Sub-spec 3 architecture seam (client-side read-only Python mirror locked by parity tests + zero backend changes)
- **date:** 2026-12-18
- **context:** Planning `02-DOCS/wiki/sdd/plans/live-code-view-and-run-ui.md` required deciding how live Python 3.12 preview stays synchronized with Sub-spec 1 (`backend/internal/program/validate.go`, `backend/internal/codegen/python.go`) while meeting the `≤ 150 ms` performance budget and honoring Constitution Principle 3.
- **options considered:**
  1. Pure TypeScript read-only mirror (`frontend/src/domain/pythonPreview.ts`) with automated verbatim parity tests against Go `codegen.Generate`, consuming existing `POST /api/v1/programs/run` with `backend/` untouched.
  2. Add a new preview-only backend endpoint (`POST /api/v1/programs/preview`) called with debounce on every canvas edit.
- **decision:** Option 1 — pure TypeScript read-only mirror locked by verbatim parity tests + existing `POST /api/v1/programs/run` endpoint (`backend/` untouched).
- **why:** Guarantees instantaneous `≤ 150 ms` offline-safe live preview, keeps authoritative validation/compilation/execution strictly server-side in Go + Python sandbox (Constitution Principle 3), eliminates silent drift through live Go parity verification, and keeps Sub-spec 3 tightly scoped under `frontend/`.
- **supersedes:** none

---

## D-0012 — Land Sub-spec 3 via PR awaiting human review (no self-merge)
- **date:** 2026-12-18
- **context:** `feat/live-code-view-and-run-ui` passed closing verification (`r2`, commit `260d37c`, 12 test files / 63 tests, `src/domain/` 93.62% lines / 100% funcs, 0 `axe-core` violations, live Sub-spec 1 Go backend parity 5/5 verbatim + `["a","float-1"]` validation `block_id` parity, `backend/` untouched) and Round 2 whole-branch closing review (`APPROVE`, 0 findings after fixing `F1–F4`). `rsc risk --base origin/main` reports Tier 1 with zero `REVIEW.md` always-human paths, but the branch exceeds the 400-line / 12-file PR review budget.
- **options considered:**
  1. Open Pull Request against `main` and leave it open for human review without self-merging.
  2. Self-merge the PR automatically under autopilot because `rsc risk` is Tier 1.
- **decision:** Option 1 — open PR on `feat/live-code-view-and-run-ui` against `main` and leave open for human review.
- **why:** Respects `02-DOCS/wiki/sdd/config.yaml`'s `ask-on-risk` delivery strategy above the 400-line / 12-file review budget and gives the human owner final sign-off on Sub-spec 3 (completing all 3 challenge sub-specs).
- **supersedes:** none

---

## D-0013 — Sub-spec 4 (`strings-and-http-blocks`): host-mediated HTTP IPC and string support
- **date:** 2026-12-20
- **context:** After completing Sub-specs 1–3, the user selected the challenge stretch goals for **string values & blocks** (`string`, `concat`, print/compare) and **HTTP request blocks** (`GET`/`POST` with SSRF protections), starting with an SDD spec and plan.
- **options considered:**
  1. Host-mediated HTTP via Go `internal/httpguard` (CIDR blocklist, DNS resolution + pinned-IP `DialContext`, redirect re-validation, size/time/count caps, optional `HTTP_ALLOWED_HOSTS` & kill-switch) communicating with the isolated Python sandbox over dedicated IPC pipes (`fd 4`/`fd 5`), keeping `import`, `socket`, and `urllib` 100% blocked inside Python.
  2. Allowing direct `urllib.request` / `http.client` imports inside the Python sandbox.
- **decision:** Option 1 — host-mediated HTTP via Go `internal/httpguard` + dedicated IPC pipes; string literals (`string`) and `concat` (`str(l) + str(r)`) with widened `RunResult.variables` (`number | string`).
- **why:** Preserves Constitution Principle 13 (zero direct Python networking or imports), provides real SSRF defense-in-depth including DNS rebinding and redirect protection in Go, and maintains deterministic Go↔TS live preview parity.
- **supersedes:** none



