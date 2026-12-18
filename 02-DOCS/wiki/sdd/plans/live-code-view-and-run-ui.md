---
type: plan
title: Plan — Live Code View & Run UI
description: Structure-level implementation plan and ordered task list for Sub-spec 3 — live read-only Python 3.12 preview mirror, block-linked validation checklist, draft execution client & UI, syntax highlighting, WCAG 2.2 AA contrast, and right-rail coordination.
tags: [sdd, plan, vue, typescript, python, code-view, accessibility]
timestamp: 2026-12-18T20:28:00Z
topic: sdd
slug: live-code-view-and-run-ui
status: approved
---

# Plan — Live Code View & Run UI

> Spec: [../specs/live-code-view-and-run-ui.md](../specs/live-code-view-and-run-ui.md) · Constitution: [../constitution.md](../constitution.md) · Status: approved (autopilot Stages 3–5)
> Last updated: 2026-12-18

## 0. Global Constraints

- **Workspace boundary:** All production changes live strictly under `frontend/` (Vue 3 + strict TypeScript + Vite + DrawFlow + `pnpm`). **`backend/` remains completely untouched** — Sub-spec 1 already ships `POST /api/v1/programs/run` returning `RunResult` verbatim.
- **Sub-spec 1 execution contract (consumed verbatim from `backend/internal/service/service.go` & `backend/internal/httpapi/router.go`):**
  - `POST /api/v1/programs/run` body: `{ "graph": Graph }`
  - `200 OK` `RunResult`: `{ status: "succeeded" | "runtime_error" | "timeout" | "resource_limit", python_code: string, output: string, output_truncated: boolean, truncation_notice?: string, variables: Record<string, number>, error?: { code: string, message: string } }`
  - `400` / `422` `{ error: { code, message, details?: ValidationIssue[] } }` (`sandbox_policy_violation` or `validation_error` with `block_id`)
  - `500` / network failure → sanitized plain-language `ClientError` with `Retry`, never revealing stack traces, raw Python tracebacks, or host paths.
- **Constitution Principle 3 parity seam (`D-0011`):**
  - `frontend/src/domain/pythonPreview.ts` is a pure, deterministic read-only display mirror of `backend/internal/program/validate.go` and `backend/internal/codegen/python.go` (enabling `≤ 150 ms` instant preview without network latency).
  - Authoritative validation, compilation, and all Python 3.12 execution remain strictly server-side inside the Go backend + isolated Python sandbox.
  - Automated parity tests verify `previewProgram(graph).code` equals Sub-spec 1's real Go `codegen.Generate(ast)` **character-for-character** across every block kind, nesting pattern, precedence rule, empty `pass` body, and numeric formatting edge case.
- **Keyboard & WCAG 2.2 AA rules:**
  - `Code & Run` starts **open** on desktop. On viewports `< 1280px`, opening `Saved Programs` swaps the right rail to Saved Programs; at `≥ 1280px`, both panels can stay open side by side. Closing `Saved Programs` restores `Code & Run` only if it was open before.
  - Triggering `Run` (`Ctrl/Cmd+Enter`, toolbar button, or panel button) auto-opens `Code & Run` if closed (swapping Saved Programs on `< 1280px`).
  - `Ctrl/Cmd+Enter`: suppressed inside open modals, **allowed** inside editable inputs without interrupting typing.
  - `Ctrl/Cmd+J`: suppressed inside open modals **and** editable inputs.
  - Closing `Code & Run` while focus is inside it returns focus to the toolbar `Code` toggle button.
  - Every syntax-highlighting token, status badge, and block error highlight satisfies WCAG 2.2 AA (`≥ 4.5:1` text, `≥ 3:1` UI/graphical), verified mathematically from `tokens.css` in `contrast.test.ts`; status never relies on color alone; `axe-core` reports `0` violations.
- **Quality & coverage floor:** `prettier --check`, `eslint --max-warnings=0`, `vue-tsc --noEmit`, `vite build`, `vitest run --coverage` (`≥ 80%` lines on `frontend/src/domain/`), and `backend/scripts/verify.sh` all green.
- **Git & authorship:** Branch `feat/live-code-view-and-run-ui` off `main` (`4b63fea`), gitmoji + Conventional Commits, authored solely by `Christian`, zero AI trailers/footers.

## 1. Architecture

```text
[ App.vue + Ctrl/Cmd+Enter / Ctrl/Cmd+J + <1280px matchMedia ]
   |                  |                      |                    |
   v                  v                      v                    v
[ EditorToolbar ] [ DrawflowCanvas ]   [ CodeRunPanel ]    [ SavedProgramsDrawer ]
  (+ Run, + Code)   (BlockNodeCard      - Copy / Clear / Run
                     error highlight    - Syntax-highlighted Python
                     & focus target)    - Block-linked validation checklist
                                        - Output, Truncation, Sorted Variables
                                        - Runtime/Timeout/Limit/Banner errors
                             \              /
                              v            v
                 [ useEditorWorkspace (single source of truth) ]
                        |                             |
                        v                             v
         [ domain/pythonPreview.ts ]        [ api/programClient.ts ]
         (pure mirror of Go validate        (POST /api/v1/programs/run
          & codegen + line tokenizer)        + RunResult sanitization)
```

- **Key seam (`D-0011`):** Extend existing `frontend/src/domain/`, `api/`, `state/`, `styles/`, and `components/` cleanly rather than introducing parallel state stores or touching `backend/`. Keep run error banner state independent from save/list error state where appropriate (or cleanly scoped via `BannerSource = "list" | "load" | "save" | "run"`), and use an edit-revision counter (`graphRevision`) so in-flight `Run` responses mark themselves **Outdated** deterministically if the canvas changed during execution.

## 2. Interfaces & Contracts

### `frontend/src/domain/pythonPreview.ts`
```ts
export interface PreviewResult {
  status: "empty" | "valid" | "invalid";
  code: string;
  issues: ValidationIssue[];
}

export type PythonTokenKind =
  "keyword" | "builtin" | "number" | "operator" | "identifier" | "plain";

export interface PythonToken {
  kind: PythonTokenKind;
  text: string;
}

export function formatPythonNumber(value: number): string;
export function isValidPythonIdentifier(name: string): boolean;
export function previewProgram(graph: Graph): PreviewResult;
export function tokenizePythonLine(line: string): PythonToken[];
```

### `frontend/src/api/programClient.ts` (additions)
```ts
export type RunStatus = "succeeded" | "runtime_error" | "timeout" | "resource_limit";

export interface RunErrorDetail {
  code: string;
  message: string;
}

export interface RunResult {
  status: RunStatus;
  python_code: string;
  output: string;
  output_truncated: boolean;
  truncation_notice?: string;
  variables: Record<string, number>;
  error?: RunErrorDetail;
}

// ProgramApiClient addition:
runDraft(graph: Graph): Promise<RunResult>;
```
Sanitizes `RunResult.error.message` and `truncation_notice` through `isSafeUserMessage` (safe plain-language fallback if unsafe/malformed).

### `frontend/src/state/useEditorWorkspace.ts` (additions)
```ts
isCodePanelOpen: Readonly<Ref<boolean>>;        // default: true
codePreview: ComputedRef<PreviewResult>;        // live previewProgram(graph)
isRunning: Readonly<Ref<boolean>>;
runResult: Readonly<Ref<RunResult | null>>;
isRunOutdated: Readonly<Ref<boolean>>;
highlightedBlockIds: Readonly<Ref<string[]>>;
copyStatus: Readonly<Ref<{ kind: "success" | "error"; message: string } | null>>;

openCodePanel(): void;
closeCodePanel(): void;
toggleCodePanel(): void;
setCompactViewport(compact: boolean): void;     // < 1280px right-rail coordination
runProgram(): Promise<RunResult | null>;
clearRunResults(): void;
highlightBlock(blockId: string): void;
clearBlockHighlights(): void;
reportCopyStatus(kind: "success" | "error", message: string): void;
```
- `requestNewProgram()` / `requestLoadProgram()` confirmation resets `runResult = null`, `isRunOutdated = false`, `highlightedBlockIds = []`, `copyStatus = null`, and clears any run banner error.
- `isDirty` is NEVER mutated by `runProgram()`, `clearRunResults()`, `openCodePanel()`, or `highlightBlock()`.
- Any mutation to `graph` increments `graphRevision`, removes the mutated block ID from `highlightedBlockIds` (and clears all highlights if `codePreview.status !== "invalid"`), and sets `isRunOutdated = true` whenever `runResult !== null || isRunning`.

## 3. Acceptance-Criteria Traceability

| AC | Tasks | Proof |
| --- | --- | --- |
| AC-1 | T003, T005, T006 | Initial open Code & Run, empty/idle guidance, Copy disabled, `< 1280px` swap & restore |
| AC-2 | T001, T005, T007 | Verbatim Go `codegen` parity tests + `<= 150 ms` 100-node timing + syntax tokens |
| AC-3 | T003, T005 | Clipboard success + rejected/missing clipboard fallback notice + ARIA announce |
| AC-4 | T001, T003, T005, T006 | Validation checklist, click/Enter highlight & focus, invalid `Run`, auto-clear |
| AC-5 | T002, T003, T005, T006 | Auto-open on `Run`, draft snapshot, `isDirty` untouched, busy guard, in-flight Outdated |
| AC-6 | T005, T007 | Succeeded output, `No printed output`, sorted variables (`5`, `2.5`, `0`), empty run |
| AC-7 | T002, T005 | Truncated badge & `truncation_notice` rendering |
| AC-8 | T002, T005, T007 | `runtime_error` / `timeout` / `resource_limit` preserving code & partial output |
| AC-9 | T003, T005 | Outdated badge on edit; `Clear`, `New`, `Load` reset |
| AC-10 | T002, T003, T005 | Network/server/`sandbox_policy_violation` safe banner with `Retry` |
| AC-11 | T004, T005, T006 | `Ctrl/Cmd+Enter` & `Ctrl/Cmd+J` rules, focus restore on close, `axe-core`, WCAG AA contrast |

## 4. Ordered Task List

- **T001** — Pure TypeScript `pythonPreview.ts` mirror + syntax line tokenizer + parity & `<= 150 ms` 100-node timing tests (`src/domain/pythonPreview.ts`, `src/domain/pythonPreview.test.ts`).
- **T002** — Extend `ProgramApiClient` & `HttpProgramClient` with `runDraft(graph)` and safe `RunResult` sanitization (`src/api/programClient.ts`, `src/api/programClient.test.ts`).
- **T003** — Extend `useEditorWorkspace` with panel visibility, right-rail `< 1280px` coordination, live `codePreview`, `runProgram()` (auto-open, snapshot revision, duplicate guard, invalid-draft highlight), `clearRunResults()`, `highlightedBlockIds` lifecycle, and `copyStatus` (`src/state/useEditorWorkspace.ts`, `src/state/useEditorWorkspace.test.ts`).
- **T004** — Add WCAG 2.2 AA syntax-highlighting, status-badge, and block-error-highlight tokens to `tokens.css` & `base.css`, and extend mathematical contrast verification in `contrast.test.ts`.
- **T005** — Build `CodeRunPanel.vue` (Copy/Clear/Run controls, line-numbered syntax-highlighted Python, empty guidance, block-linked validation checklist, Results/Output/Truncation/Sorted Variables/Error/Outdated views) + `CodeRunPanel.test.ts`.
- **T006** — Wire `EditorToolbar.vue` (`Run`, `Code` toggle, close focus restore), `BlockNodeCard.vue` (non-color + color error highlight & badge), `ShortcutsHelpDialog.vue` (`Ctrl/Cmd+Enter`, `Ctrl/Cmd+J`), and `App.vue` (`matchMedia < 1280px` listener, global shortcuts, focus jump to offending block, `axe-core` audit) + `App.test.ts`.
- **T007** — Closing verification (both `verify.sh` scripts, live Sub-spec 1 Go backend parity + `/api/v1/programs/run` E2E transcript covering success, empty, runtime error with partial output, and validation `block_id`), closing branch review, archive, and PR.

## 5. Review Forecast & Risks

| Risk | Mitigation |
| --- | --- |
| Silent drift between `pythonPreview.ts` and Go `validate.go` / `python.go` | Exact 1:1 port + live Go `codegen` / `/run` parity check in T007 covering all 9 block kinds, nested control flow, precedence, empty `pass` bodies, and edge identifiers |
| In-flight `Run` finishing after user edits canvas or clicks `New`/`Load` | Snapshot `graphRevision` and `workspaceEpoch` when `Run` starts; ignore stale response after `New`/`Load`, mark `isRunOutdated = true` after edits |
| Save/List banner colliding with Run banner errors | Track `BannerSource` including `"run"`; Retry calls `runProgram()` cleanly without touching dirty state or saved programs |
| Exceeding `400`-line / `12`-file PR review budget | Expected (Sub-spec 3 adds `pythonPreview`, `CodeRunPanel`, tests, and integration); open PR for human review without self-merging (matching `D-0006`/`D-0009`) |
