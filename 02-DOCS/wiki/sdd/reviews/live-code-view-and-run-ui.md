---
type: review
title: Closing Review — live-code-view-and-run-ui
description: Whole-branch adversarial closing review against spec, constitution, and REVIEW.md prior to shipping PR.
tags: [sdd, review]
timestamp: 2026-12-18T20:38:30Z
topic: sdd
slug: live-code-view-and-run-ui
source_state: 260d37c (clean)
---

# Closing Review — live-code-view-and-run-ui

> Summary: `0 findings: 0 blocker, 0 major, 0 nit` (after resolving `F1` major + `F2–F4` nits in commit `260d37c`)
> Risk tier (`rsc risk --base origin/main`): **Tier 1** (`default`, `docs`) · Always-human paths touched (`REVIEW.md`): **none** (`backend/` untouched)
> Verdict: **`APPROVE`** (open PR for human review — do not self-merge because branch exceeds the 400-line / 12-file PR review budget)

## Attack list

1. **Spec fidelity (`AC-1..AC-11` & clarifications):** Verified open default Code & Run panel, `< 1280px` right-rail swap & conditional restore, auto-open on `Run`, exact Go parity mirror, Copy success/fallback, block-linked validation checklist & non-color highlights, draft-only `Run` without altering `isDirty`, truncation/runtime/timeout/limit/Outdated/Clear/Retry flows, and `Ctrl/Cmd+Enter` / `Ctrl/Cmd+J` modal & input rules.
2. **Cross-layer parity & sanitization:** Verified `pythonPreview.ts` vs `validate.go` / `python.go` (62 reserved identifiers, dunder rule, cycles, diamond cap, `pass` bodies, math precedence, inclusive `for`, fixed-decimal formatting), live loopback Go E2E (`5/5` verbatim matches + `["a","float-1"]` validation `block_id` parity), and `programClient.ts` `runDraft` sanitization.
3. **Security, WCAG 2.2 AA & scope hygiene:** Confirmed zero `v-html`/`innerHTML`/`eval`, `matchMedia` cleanup, focus restoration on close, WCAG 2.2 AA contrast tokens & `axe-core` 0 violations, zero `backend/` changes, zero scope creep, and clean `Christian`-only commit history with zero AI trailers.

## Findings & outcomes

| ID | Severity | Location | Finding | Outcome |
| --- | --- | --- | --- | --- |
| F1 | major | `frontend/src/state/useEditorWorkspace.ts` | `runProgram()` cleared `isRunOutdated` optimistically and did not restore it on network/server/policy catch branches when prior `runResult` remained visible. | **fixed** in `260d37c`: captured `wasOutdated` before clearing and restored `isRunOutdated = true` across all catch branches when `runResult !== null && (wasOutdated || graphRevision !== submittedRevision)`, with regression test in `useEditorWorkspace.test.ts`. |
| F2 | nit | `frontend/src/api/programClient.ts` | `runDraft()` reused save-specific `400`/`422` fallback wording (`"could not be saved"`). | **fixed** in `260d37c`: parameterized `ErrorOperation = "save" \| "run"`, with plain-text `422` test in `programClient.test.ts`. |
| F3 | nit | `frontend/src/domain/pythonPreview.ts` | `formatPythonNumber()` fell back to JS scientific notation (`1e-7`, `1e+21`) instead of Go's fixed-decimal `strconv.FormatFloat(..., 'f', -1, 64)`. | **fixed** in `260d37c`: expanded scientific notation to fixed decimals, with tests in `pythonPreview.test.ts`. |
| F4 | nit | `frontend/src/components/CodeRunPanel.vue` | `Clear` remained enabled while a `Run` was in flight, allowing the resolving run to repopulate cleared results. | **fixed** in `260d37c`: disabled `Clear` while `workspace.isRunning.value` is true. |

## Verdict: `APPROVE`
