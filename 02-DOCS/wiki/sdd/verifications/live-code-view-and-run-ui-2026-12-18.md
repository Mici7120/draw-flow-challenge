---
type: verification
title: Verification — live-code-view-and-run-ui — 2026-12-18
description: Evidence-backed closing verification record for Sub-spec 3 — live Python preview parity mirror, draft execution UI, WCAG 2.2 AA & axe-core checks, live Go backend parity & /run E2E, and AC-1..AC-11 proof.
tags: [sdd, verification]
timestamp: 2026-12-18T20:35:00Z
topic: sdd
slug: live-code-view-and-run-ui
source_state: ef7d121 (clean)
---

# Verification — live-code-view-and-run-ui — 2026-12-18

> Measured on fresh runs at commit `ef7d121` (`backend/` untouched).

## Stack gate

- `cd frontend && ./scripts/verify.sh` → **PASS**
  - `pnpm format:check` (`prettier --check .`): clean
  - `pnpm lint` (`eslint . --max-warnings 0`): clean (0 errors, 0 warnings)
  - `pnpm typecheck` (`vue-tsc --noEmit` with `"strict": true`, `"noUncheckedIndexedAccess": true`): clean
  - `pnpm test:coverage` (`vitest run --coverage`): **12 test files passed / 63 tests passed**
  - Coverage (`frontend/src/domain/`): **93.70% lines / 93.70% stmts / 88.95% branches / 100% funcs** (`>= 80%` floor)
    - `programModel.ts`: **100% lines / 100% branches / 100% funcs**
    - `guardrails.ts`: **97.66% lines / 96.59% branches / 100% funcs**
    - `pythonPreview.ts`: **92.11% lines / 93.33% branches / 100% funcs**
    - `drawflowCodec.ts`: **89.91% lines / 66.66% branches / 100% funcs**
  - `pnpm build` (`vite build`): clean (`57 modules transformed`, `dist/assets/index-LjE31W3s.css` 21.78 kB, `dist/assets/index-DPHarO13.js` 204.76 kB)
- `cd backend && ./scripts/verify.sh` → **PASS** (`backend/` untouched; all 6 core packages `83.4%`–`97.0%`)
- `npx @ericrisco/rsc spec gate 02-DOCS/wiki/sdd/specs/live-code-view-and-run-ui.md` → **PASS** (`8/8` typed)

## Live Sub-spec 1 verbatim parity & `/api/v1/programs/run` E2E

Executed the actual frontend `previewProgram` (`frontend/src/domain/pythonPreview.ts`) and `HttpProgramClient.runDraft` (`frontend/src/api/programClient.ts`) over loopback HTTP (`127.0.0.1:18082`) against the verbatim Sub-spec 1 Go HTTP router (`httpapi.NewRouter`), `ProgramService`, `MemoryStore`, `codegen.Generate`, and real Python 3.12 `sandbox.Runner` (isolated scratch copy, `backend/` untouched):

```json
[
  {"case":"empty_start_only","status":"succeeded","code_match":true,"output":"","vars":{}},
  {"case":"sum_demo","status":"succeeded","code_match":true,"output":"5","vars":{"x":5}},
  {"case":"assign_only_no_folding","status":"succeeded","code_match":true,"output":"","vars":{"total":20}},
  {"case":"nested_for_if_else_pass_and_precedence","status":"succeeded","code_match":true,"output":"9","vars":{"i":4,"n":3,"total":9}},
  {"case":"runtime_error_div_zero_partial_output","status":"runtime_error","code_match":true,"output":"1","vars":{}}
]
```
Invalid draft (`floating_block` + reserved identifier `print`): `previewProgram` and backend `422 validation_error` reported identical offending block IDs: `["a","float-1"]`.

## Acceptance criteria (spec)

- [x] **AC-1 (Initial Code & Run panel state):** Proven in `src/App.test.ts`, `src/components/CodeRunPanel.test.ts`, and `src/state/useEditorWorkspace.test.ts` — right-side panel starts open with starter `Start`, empty guidance, idle results, `Run` enabled, `Copy` disabled, and `< 1280px` swap/restore coordination.
- [x] **AC-2 (Live Python preview & exact Sub-spec 1 parity):** Proven in `src/domain/pythonPreview.test.ts` (`100`-node timing `3 ms <= 150 ms`) and the live Go parity suite above (`code_match: true` across all 5 cases incl. nested `for`/`if_else`/`pass`/math precedence/`total = 4 * 5`).
- [x] **AC-3 (Copy Python code & clipboard fallback):** Proven in `src/components/CodeRunPanel.test.ts` — exact Python copied with confirmation and safe inline alert on clipboard rejection.
- [x] **AC-4 (Incomplete draft checklist & block highlighting):** Proven in `src/domain/pythonPreview.test.ts`, `src/components/CodeRunPanel.test.ts`, `src/state/useEditorWorkspace.test.ts`, and `src/App.test.ts` — checklist names offending blocks (incl. cycles, `> 100` nodes, floating, invalid identifiers, non-integer `for` bounds), disables `Copy`, click/Run highlights (dashed border + `Issue` badge) & focuses offending blocks while keeping prior results `Outdated`, and editing/deleting/resolving clears highlights.
- [x] **AC-5 (Run current draft without saving & auto-open):** Proven in `src/state/useEditorWorkspace.test.ts` and `src/App.test.ts` — auto-opens closed panel, leaves `isDirty` untouched, ignores duplicate triggers, marks in-flight edited results `Outdated`, drops stale results after `New`/`Load`, and announces outcomes.
- [x] **AC-6 (Succeeded run: output, empty output & variables):** Proven in `src/components/CodeRunPanel.test.ts` and live Go E2E — `Succeeded` badge, exact output or `No printed output`, alphabetically sorted variables formatted cleanly (`5`, `2.5`, `0`) or `No variables assigned`.
- [x] **AC-7 (Truncated output display):** Proven in `src/api/programClient.test.ts` and `src/components/CodeRunPanel.test.ts` — `Output truncated` badge + sanitized `truncation_notice`.
- [x] **AC-8 (Runtime, timeout & resource-limit failures):** Proven in `src/api/programClient.test.ts`, `src/components/CodeRunPanel.test.ts`, and live Go E2E — preserves executed Python snapshot and partial output with sanitized error messages (zero tracebacks or host paths).
- [x] **AC-9 (Outdated badge & Clear/New/Load reset):** Proven in `src/state/useEditorWorkspace.test.ts` and `src/components/CodeRunPanel.test.ts`.
- [x] **AC-10 (Safe error handling on unreachable service & policy rejection):** Proven in `src/api/programClient.test.ts` and `src/state/useEditorWorkspace.test.ts` — plain-language alert banner with `Retry`, canvas edits preserved.
- [x] **AC-11 (Keyboard parity, input-safe shortcuts & WCAG 2.2 AA):** Proven in `src/styles/contrast.test.ts` (all syntax tokens, status badges, and highlight borders `>= 4.5:1` / `>= 3:1`), `src/App.test.ts` (`Ctrl/Cmd+J` blocked in inputs & modals + focus restore to toolbar toggle, `Ctrl/Cmd+Enter` allowed in inputs & blocked in modals, `axe-core` 0 violations).

## Rollback plan

- Revert the feature PR merge commit (`git revert <merge-sha>`). `backend/` is completely untouched.

## Capas no ejecutadas

- **HERRAMIENTA-AUSENTE** — Headless Chromium/Playwright visual layout check (including live CSS `@media`/resize of `matchMedia`) is absent on this VM; logic was verified in Vitest + jsdom + `axe-core` + mathematical `contrast.test.ts`.
- **SUSTITUIDA** — Live Go E2E ran against `MemoryStore` + real Python 3.12 `sandbox.Runner` rather than a live Dgraph container.
- **HERRAMIENTA-AUSENTE (backend)** — `staticcheck`, `golangci-lint`, and `govulncheck` remain absent (`[skip]`).

## Verdict: PASS — ready for closing review.
