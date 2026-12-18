---
type: archive
title: Final Report — live-code-view-and-run-ui
description: Shipped PR summary, verification evidence, closing review outcome, and landing decision for Sub-spec 3.
tags: [sdd, archive, ship]
timestamp: 2026-12-18T20:38:45Z
topic: sdd
slug: live-code-view-and-run-ui
---

# Final Report — Live Code View & Run UI

## What shipped
- Pure TypeScript read-only Python 3.12 preview mirror & line tokenizer (`frontend/src/domain/pythonPreview.ts`) matching Sub-spec 1's `backend/internal/program/validate.go` and `backend/internal/codegen/python.go` verbatim (62 reserved identifiers, dunder rule, cycles, diamond complexity cap, `pass` empty bodies, nested math parenthesization, inclusive `for`, fixed-decimal number formatting, `<= 150 ms` 100-node budget) — **92.11%→92.01% lines / 100% funcs**, total `src/domain/` **93.62% lines / 100% funcs**.
- Extended REST persistence client (`frontend/src/api/programClient.ts`) adding `runDraft(graph)` (`POST /api/v1/programs/run`), strict `RunResult` shape validation, safe `error`/`truncation_notice` sanitization, and operation-specific `"run"` vs `"save"` `400`/`422` fallback wording.
- Extended single-source-of-truth workspace engine (`frontend/src/state/useEditorWorkspace.ts`) adding `isCodePanelOpen` (default `true`), `< 1280px` right-rail swap & conditional restore, `codePreview`, `runProgram()` (auto-open panel, snapshot isolation, duplicate guard, `isDirty` untouched, `workspaceEpoch` stale cancellation, `Outdated` preservation across edits/in-flight/failures), `clearRunResults()`, `highlightedBlockIds` auto-clear lifecycle, and `copyStatus`.
- WCAG 2.2 AA syntax-highlighting, status-badge, and block-error-highlight tokens (`frontend/src/styles/tokens.css`, mathematically verified in `contrast.test.ts`), accessible `CodeRunPanel.vue`, toolbar `Run` & `Code & Run` controls (`EditorToolbar.vue`), non-color + color block highlight & `Issue` badge (`BlockNodeCard.vue`), documented `Ctrl/Cmd+Enter` and `Ctrl/Cmd+J` shortcuts (`ShortcutsHelpDialog.vue`), and `matchMedia` `< 1280px` coordination + close-panel focus restoration (`App.vue`).
- Live Sub-spec 1 Go backend parity & `/api/v1/programs/run` E2E confirming **5/5 verbatim Python matches** (empty `Start`, `"Sum Demo"`, `total = 4 * 5`, nested `for`/`if_else`/`pass`/math precedence, runtime division-by-zero with partial output) and identical validation `block_id`s (`["a","float-1"]`).

## Artifacts
- Spec: [../../specs/live-code-view-and-run-ui.md](../../specs/live-code-view-and-run-ui.md)
- Plan & tasks: [../../plans/live-code-view-and-run-ui.md](../../plans/live-code-view-and-run-ui.md)
- Analysis: [../../analysis/live-code-view-and-run-ui.md](../../analysis/live-code-view-and-run-ui.md)
- Progress & decision queue: [../../progress/live-code-view-and-run-ui.md](../../progress/live-code-view-and-run-ui.md)
- Verification (r1): [../../verifications/live-code-view-and-run-ui-2026-12-18.md](../../verifications/live-code-view-and-run-ui-2026-12-18.md)
- Verification (r2, latest): [../../verifications/live-code-view-and-run-ui-2026-12-18-r2.md](../../verifications/live-code-view-and-run-ui-2026-12-18-r2.md)
- Closing review: [../../reviews/live-code-view-and-run-ui.md](../../reviews/live-code-view-and-run-ui.md)

## Landing decision
- Opened Pull Request on branch `feat/live-code-view-and-run-ui` against `main` (`4b63fea`) and left open for human review — **not self-merged** because the branch exceeds the 400-line / 12-file PR review budget (`config.yaml` `ask-on-risk`, `D-0012`).
