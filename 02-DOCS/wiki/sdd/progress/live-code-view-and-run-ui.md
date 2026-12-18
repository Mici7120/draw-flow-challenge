---
type: progress
title: Progress — Live Code View & Run UI
description: Append-only Stage 4 TDD, risk, and per-task review ledger for Sub-spec 3 (live-code-view-and-run-ui).
tags: [sdd, progress, ledger]
timestamp: 2026-12-18T20:28:45Z
topic: sdd
slug: live-code-view-and-run-ui
---

# Progress — Live Code View & Run UI

> Spec: [../specs/live-code-view-and-run-ui.md](../specs/live-code-view-and-run-ui.md) · Plan: [../plans/live-code-view-and-run-ui.md](../plans/live-code-view-and-run-ui.md) · Analysis: [../analysis/live-code-view-and-run-ui.md](../analysis/live-code-view-and-run-ui.md) (`GATE: PASS`)
> Mode: Autopilot (approved Stages 3–5; closing PR left open for human review)

## Task Ledger (append-only)

| Task | Base SHA | Commit SHA | Risk Tier | TDD (Red→Green) | Review Rounds | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T001 | `54e6f08` | `11a0443` | 1 | red→green (10+1 tests) | — | done | `pythonPreview.ts` mirror + syntax tokenizer, 92.11% lines / 100% funcs, `100`-node `3 ms <= 150 ms` |
| T002 | `11a0443` | `41a96fa` | 1 | pass (5/5 tests) | — | done | `HttpProgramClient.runDraft()` + safe `RunResult` sanitization |
| T004 | `41a96fa` | `89e32ee` | 1 | pass (contrast 2/2) | — | done | WCAG 2.2 AA syntax, badge, and block-error highlight tokens in `tokens.css` |
| T003 | `89e32ee` | `5a1bc83` | 1 | pass (8/8 tests) | — | done | `useEditorWorkspace`: `isCodePanelOpen`, `< 1280px` swap/restore, `runProgram` snapshot/Outdated/epoch, highlights |
| T005 | `5a1bc83` | `ef7d121` | 1 | pass (3/3 tests) | — | done | `CodeRunPanel.vue`: syntax highlight, Copy/Clear/Run, validation jump, truncation, sorted variables, runtime error snapshot |
| T006 | `5a1bc83` | `ef7d121` | 1 | pass (4/4 App tests) | — | done | Toolbar `Run`/`Code & Run`, `BlockNodeCard` highlight/Issue badge, `ShortcutsHelpDialog`, `App.vue` `matchMedia`/shortcuts/focus restore/`axe-core` 0 violations |
| T007 | `ef7d121` | `260d37c` | 1 | pass (63/63 + live E2E) | 2 (`APPROVE`) | done | Live Go parity 5/5 verbatim + `["a","float-1"]` validation `block_id`s, closing review F1–F4 fixed (`260d37c`), 93.62% domain coverage |

## Decision queue

*(None — no `blocking` or `review-after` entries open.)*
