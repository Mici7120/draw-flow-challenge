---
type: verification
title: Verification — live-code-view-and-run-ui — 2026-12-18 (r2)
description: Post-closing-review fresh verification receipt confirming F1–F4 fixes at commit 260d37c.
tags: [sdd, verification]
timestamp: 2026-12-18T20:37:50Z
topic: sdd
slug: live-code-view-and-run-ui
source_state: 260d37c (clean)
---

# Verification — live-code-view-and-run-ui — 2026-12-18 (r2)

> Supersedes [live-code-view-and-run-ui-2026-12-18.md](live-code-view-and-run-ui-2026-12-18.md) after resolving closing review findings **F1–F4** in commit `260d37c`.

## What changed since r1 (`ef7d121` → `260d37c`)

- **F1 (major):** Captured `wasOutdated` before clearing `isRunOutdated` in `runProgram()` (`frontend/src/state/useEditorWorkspace.ts`) and restored `isRunOutdated = true` on **both** validation and network/server/policy catch branches when prior `runResult` remains present; added regression test in `useEditorWorkspace.test.ts`.
- **F2 (nit):** Parameterized `fallbackMessageForStatus`, `parseErrorResponse`, and `requestJsonObject` with `ErrorOperation = "save" | "run"` (`frontend/src/api/programClient.ts`) so `runDraft` `400`/`422` fallbacks read `"The program could not be run because some input is invalid."`; added regression test in `programClient.test.ts`.
- **F3 (nit):** Expanded scientific notation to fixed-decimal notation in `formatPythonNumber()` (`frontend/src/domain/pythonPreview.ts`) matching Go `strconv.FormatFloat(v, 'f', -1, 64)`; added `1e-7`, `-1.25e-7`, and `1e21` assertions in `pythonPreview.test.ts`.
- **F4 (nit):** Disabled `Clear` in `frontend/src/components/CodeRunPanel.vue` while `workspace.isRunning.value` is true.

## Stack gate (fresh at `260d37c`)

- `cd frontend && ./scripts/verify.sh` → **PASS**
  - `prettier --check .`, `eslint --max-warnings=0`, `vue-tsc --noEmit`, `vite build` (`57 modules transformed`): clean
  - `vitest run --coverage`: **12 test files passed / 63 tests passed**
  - `frontend/src/domain/` coverage: **93.62% lines / 93.62% stmts / 88.26% branches / 100% funcs** (`>= 80%` floor)
  - `axe-core`: **0 violations**
- `cd backend && ./scripts/verify.sh` → **PASS** (`backend/` untouched; all 6 core packages `83.4%`–`97.0%`)

## Verdict: PASS — F1–F4 resolved and ready for Round 2 approval.
