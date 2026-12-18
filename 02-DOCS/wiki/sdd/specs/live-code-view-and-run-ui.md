---
type: spec
title: Spec — Live Code View & Run UI
description: WHAT and WHY for Sub-spec 3 of draw-flow-challenge — live read-only Python 3.12 preview, block-linked validation feedback, draft execution UI, printed output, variables, and accessible error handling.
tags: [sdd, spec, code-view, execution, accessibility]
timestamp: 2026-12-18T20:22:00Z
topic: sdd
slug: live-code-view-and-run-ui
branch: feat/live-code-view-and-run-ui
status: planned
---

# Spec — Live Code View & Run UI

> Slug: `live-code-view-and-run-ui` · Status: planned (clarified, approved; Stages 3–5 in autopilot) · Created: 2026-12-18
> Inherits: [constitution](../constitution.md) · Sub-spec 3 of 3 (builds on [program-model-and-execution](program-model-and-execution.md) and [visual-node-editor](visual-node-editor.md))

## Problem & why
Learners can author, wire, and save visual programs (Sub-spec 2), and the program service can translate and safely execute them (Sub-spec 1), yet the workspace provides no way to see the generated Python code live or run a program and inspect its output, variables, or errors. Without that closed visual-to-code feedback loop inside the editor, learners cannot see how block changes affect real Python or verify their logic.

## Cost of not building it
The core challenge goal from README Part 2 ("Code visualization: convert nodes to Python, display it, allow running it and showing results") remains unmet. Learners and evaluators must leave the editor and submit raw requests directly to the execution service to see generated Python, printed output, or final variables.

## The cheapest alternative
Add a single `Run` button that opens a raw text/JSON modal showing the execution response after running. That avoids live preview and structured result panels, but breaks continuous visual-blocks-to-Python feedback during editing, omits block-linked validation guidance, and forces learners to read unformatted output.

## Goals
- Display live, read-only Python 3.12 updating automatically (`≤ 150 ms` for up to 100 blocks) as learners edit blocks, values, or connections — matching Sub-spec 1's executed Python verbatim on every valid graph.
- When a draft is incomplete or invalid, replace misleading Python with a plain-language validation checklist linked to the offending block(s), letting learners click or keyboard-activate any issue to highlight and focus that block on the canvas.
- Let learners execute the current canvas draft in one click or keyboard shortcut (without auto-saving or modifying saved programs) and inspect printed output (with truncation notice when capped), final variable values, and clear error feedback — keeping generated Python and partial output visible on runtime, timeout, or resource-limit failures.
- Deliver full mouse and keyboard operability, visible focus indicators, persistent assistive-technology announcements, and WCAG 2.2 AA contrast (including every syntax-highlighting token color).

## Non-goals / out of scope
- **Two-way code editing** — typing raw Python text to create or update visual blocks (the Python view stays strictly read-only).
- **Debugging & run history** — step-by-step debugger, breakpoints, variable watches, or saved execution history/comparison logs.
- **Automatic save on Run** — separate "Run saved version" vs "Run draft" modes or auto-saving before executing.
- **Optional challenge extras** — `string` data type, HTTP request blocks, integer division (`//`), modulo (`%`), compound boolean operators (`and`, `or`, `not`), `while` loops, user-defined functions, or languages beyond Python.
- **Unrequested extras** — `.py` file download, shareable public links, Undo/Redo, Copy/Paste, program deletion, user accounts, or permissions.

## Users & context
- **Programming learner:** Builds and tweaks visual logic on desktop, watches how blocks turn into readable Python, copies generated Python snippets to study or reuse, runs drafts to verify output and variables, and jumps straight to offending blocks when validation fails.
- **Challenge evaluator:** Verifies live Python accuracy (nested `if-else`, inclusive `for`, math precedence, empty `pass` bodies), draft execution output and variables, truncation/runtime/timeout/policy error presentation, keyboard parity, WCAG 2.2 AA contrast, and zero leaked tracebacks or host paths.

## What the user can do
Any learner or evaluator in the single shared workspace (no login required), starting with the right-side **Code & Run** panel **open** on desktop, can:
- Toggle the **Code & Run** panel open or closed via toolbar button or keyboard shortcut (on viewports `< 1280px`, opening **Saved Programs** swaps the right rail to Saved Programs; on viewports `>= 1280px`, both can be visible side by side; closing Saved Programs restores Code & Run only if it was open before).
- Read live, syntax-highlighted, read-only Python 3.12 reflecting the current canvas automatically (`≤ 150 ms` for up to 100 blocks).
- Copy the generated Python to the clipboard with one click or keyboard activation (disabled when no valid statements exist) and receive confirmation feedback.
- Review a plain-language validation checklist when a draft is incomplete or invalid, and click or keyboard-activate any block-referenced item to highlight and focus that block on the canvas.
- Trigger **Run** (toolbar button, panel button, or input-safe keyboard shortcut) to execute the current canvas draft directly without altering saved programs or unsaved-changes state.
- Clear displayed run results manually.

No user is allowed to:
- Edit Python text in the preview pane or submit arbitrary raw Python bypassing the visual program contract.
- Run duplicate overlapping executions while a run is already in progress.
- Access host files, network, environment variables, or disallowed Python capabilities through execution (enforced by Sub-spec 1).

## What result they get
- **Approved workspace layout sketch:**
  ```text
  ┌──────────────────────────────────────────────────────────────────────────────┐
  │ [Program Name] [• Unsaved] [New] [Save] [Save As New] [▶ Run] [- 100% +] [?] [Code ▾] [Saved ▾] │
  ├────────────────┬────────────────────────────────────────┬────────────────────┤
  │ Block Palette  │          Interactive Canvas            │ Code & Run         │
  │ (N / 100)      │                                        │ [Copy] [Clear]     │
  │                │   ┌─────────┐    ┌─────────────────┐   │ ────────────────── │
  │ Flow           │   │  Start  ├───►│ Assign  x       │   │ Python (read-only) │
  │ Statements &   │   └─────────┘    │ value ◄ [2 + 3] │   │ 1 x = 2 + 3        │
  │ Values         │                  └────────┬────────┘   │ 2 print(x)         │
  │                │                  ┌────────▼────────┐   │ ────────────────── │
  │                │                  │ Output [ x ]    │   │ Output  [Succeeded]│
  │                │                  └─────────────────┘   │ 5                  │
  │                │                                        │ ────────────────── │
  │                │  [Status / Live announcement bar]      │ Variables          │
  │                │                                        │ x = 5              │
  └────────────────┴────────────────────────────────────────┴────────────────────┘
  ```
- **Reference live preview & run example (`"Sum Demo"`):** For connected blocks computing `x = 2 + 3` and printing `x`:
  - **Code pane (live before running):**
    ```python
    x = 2 + 3
    print(x)
    ```
  - **After `Run`:** Status shows `Succeeded`, **Output** shows `5` (no truncation notice), **Variables** shows `x = 5`, and `Copy` copies `x = 2 + 3\nprint(x)` verbatim.
- **Invalid draft feedback:** When a required input is unwired or a block floats disconnected from `Start`, the Code pane lists plain-language items naming each offending block; activating an item highlights and focuses that block on the canvas.
- **Post-start failure feedback:** When execution hits division by zero, an unassigned variable, a timeout (`> 5 s`), or a resource limit, the panel displays the matching status (`Runtime error`, `Timed out`, or `Resource limit reached`), preserves the generated Python and any partial printed output emitted before failure, and shows a sanitized plain-language error message.

## What it must respect
Inherited from [constitution.md](../constitution.md) (v1.0.0), [decisions.md](../decisions.md), [program-model-and-execution.md](program-model-and-execution.md), and [visual-node-editor.md](visual-node-editor.md):
- **Exact Sub-spec 1 program & Python parity** ([constitution.md](../constitution.md) principle 3; [D-0004](../decisions.md), [D-0005](../decisions.md)): supports all 9 block kinds, math `+ - * /`, comparisons `== != < <= > >=`, inclusive `for`, `pass` empty bodies, nested parenthesization, `100`-node cap, `64 KB / 1,000`-line output truncation, and flat Python variable semantics.
- **Performance budgets** ([constitution.md](../constitution.md) principle 15): live preview finishes in `≤ 150 ms` for graphs up to 100 nodes; execution enforces Sub-spec 1's hard `≤ 5 s` wall-clock timeout.
- **Keyboard & mouse operability + WCAG 2.2 AA contrast** ([constitution.md](../constitution.md) principle 14): full mouse-free operability, visible `:focus-visible` indicators, `≥ 4.5:1` contrast for all normal text (including every syntax-highlighting token color), `≥ 3:1` contrast for UI controls, status badges, and block error highlights, status never communicated by color alone, and persistent ARIA live announcements.
- **Safe, sanitized error presentation** ([constitution.md](../constitution.md) principle 8, principle 13): zero raw Python tracebacks, host filesystem paths, stack traces, or internal persistence errors ever appear in the UI.
- **Workspace boundaries & quality bar** ([constitution.md](../constitution.md) principles 4–7, 9–11): strict types, zero-warning lint/format, `≥ 80%` line coverage on the validation/translation & run-state logic, zero regressions in Sub-specs 1 and 2, branch-and-PR workflow authored solely by the human git user.

## How it proves it
- Automated parity tests comparing live previewed Python verbatim against Sub-spec 1's real Python generator across all 9 block kinds, nested `if-else`/`for`, math precedence, empty `pass` bodies, and boundary cases, achieving `≥ 80%` line coverage.
- Automated timing test proving live preview completes in `≤ 150 ms` for a valid `100`-node program.
- Automated component and full keyboard integration tests covering `AC-1` through `AC-11`, including an `axe-core` audit (`0` violations) and mathematical WCAG 2.2 AA contrast verification covering syntax-highlighting tokens, status badges, and block error highlight colors.
- Live end-to-end verification against Sub-spec 1's execution service confirming `"Sum Demo"`, empty/assignment-only runs, runtime error with partial output, validation error block highlighting, and truncated output rendering.
- Persistent evidence recorded in `02-DOCS/wiki/sdd/verifications/live-code-view-and-run-ui-<date>.md`.

## Behaviour
- **Main paths:**
  - **Initial state:** On desktop load, the **Code & Run** panel starts **open** on the right side next to the canvas. With only the starter `Start` block (zero executable statements), the Code pane shows empty-program guidance (`No executable statements yet — connect a block after Start`), `Copy` is disabled, `Run` is ready, and Results shows idle guidance (`Run your program to see output and variables`).
  - **Live preview updates:** Whenever a block is added, edited, deleted, or rewired, the Code pane updates automatically (`≤ 150 ms` for up to 100 blocks). Valid programs render read-only, line-numbered, WCAG 2.2 AA syntax-highlighted Python matching Sub-spec 1 verbatim.
  - **Copy code:** Clicking or keyboard-activating `Copy` copies the exact generated Python text to the clipboard and announces confirmation visually and to assistive technology.
  - **Running the current draft:** Triggering `Run` (toolbar button, panel button, or `Ctrl/Cmd+Enter`) auto-opens **Code & Run** if it was closed (swapping **Saved Programs** on `< 1280px` viewports) and sends a snapshot of the current canvas graph directly to Sub-spec 1's draft execution flow without saving or modifying any stored program or dirty state. While running, `Run` displays a busy state (`Running…`) and ignores duplicate triggers.
  - **Succeeded run:** Displays status `Succeeded`, printed output in order (or `No printed output` when empty), and final variables sorted alphabetically by name with clean numeric display (`5`, `2.5`, `0`) (or `No variables assigned` when empty), and announces completion politely to assistive technology.
  - **Editing after (or during) a run:** Modifying blocks, inline values, or wires after a run starts or finishes keeps the results visible and marks them with an **Outdated** badge so learners can compare edits against the executed snapshot until they re-run or clear.
  - **Clearing results / switching programs:** Clicking `Clear` empties results and removes the Outdated badge. Triggering `New` or loading another saved program clears previous run results, the Outdated badge, and any block error highlights immediately. Closing **Code & Run** while focus is inside it returns focus to the toolbar `Code` toggle button.
- **Edge cases:**
  - **Empty program (`Start` only or zero blocks):** Preview shows empty-program guidance and disables `Copy`; running succeeds cleanly with `No printed output` and `No variables assigned`.
  - **No Output/Print block (e.g., `total = 4 * 5`):** Preview renders `total = 4 * 5` verbatim (no constant folding); running succeeds with `No printed output` and Variables showing `total = 20`.
  - **Empty `if` / `else` / `for` bodies:** Preview renders valid Python using `pass`, matching Sub-spec 1 verbatim.
  - **Truncated output (`> 64 KB` or `> 1,000` lines):** Displays the captured early output with a prominent **Output truncated** badge and Sub-spec 1's truncation notice.
  - **Right-rail coordination with Saved Programs:** On viewports `< 1280px`, opening **Saved Programs** swaps the right rail so the canvas retains horizontal space; on viewports `>= 1280px`, both rails can stay open side by side. Closing Saved Programs restores **Code & Run** only if it was open before.
  - **Block error highlight lifecycle:** Activating a validation issue (or triggering `Run` while invalid) highlights (using non-color border/badge + color) and focuses the offending block on the canvas. Editing, connecting, or deleting that block, resolving the draft to valid, clicking `Clear`, or switching programs removes the highlight automatically.
  - **Incomplete draft with valid saved program name / dirty flag:** Running never validates the program name and never alters the unsaved-changes indicator.
- **Error paths:**
  - **Incomplete or invalid draft (unwired input, floating block, invalid/reserved variable name, cyclic connection, non-integer literal `for` bound, `> 100` blocks):** Live preview shows a plain-language validation checklist naming offending block(s) instead of fake or partial Python, disables `Copy`, and links each block-referenced item to highlight & focus that block. Triggering `Run` while invalid stops before execution (or surfaces Sub-spec 1's block-referenced validation list if out of sync), announces the error assertively, highlights the offending block(s) (focusing the first), and leaves any prior run results readable with the **Outdated** badge.
  - **Runtime error** (division by zero, unassigned variable, non-integer runtime `for` bound): Displays status `Runtime error`, preserves the generated Python and any output printed before failure, and shows a sanitized plain-language error message.
  - **Timeout (`> 5 s`) or resource limit:** Displays status `Timed out` or `Resource limit reached`, preserves the generated Python and any partial output, and shows a sanitized plain-language error message.
  - **Sandbox policy rejection / unreachable service / server error:** Displays a plain-language alert banner with `Retry`, preserves all canvas edits and unsaved state, and never reveals stack traces, raw Python tracebacks, or host filesystem paths.
  - **Clipboard unavailable or denied:** Shows a plain-language error notice without crashing or clearing canvas or code state.

## Acceptance criteria
- **AC-1 (Initial Code & Run panel state):** Given a learner opens the editor on desktop, When the workspace loads, Then the right-side **Code & Run** panel starts **open** alongside the starter `Start` block displaying empty-program guidance, idle results guidance, `Run` enabled, `Copy` disabled, and working toggles for both **Code & Run** and **Saved Programs** (swapping the right rail on `< 1280px` viewports and restoring Code & Run on close only if it was previously open).
- **AC-2 (Live Python preview & exact Sub-spec 1 parity):** Given a valid visual program (including `"Sum Demo"` `x = 2 + 3; print(x)`, nested `if-else`, inclusive `for`, math precedence, and empty `pass` bodies), When the learner adds, edits, or wires blocks, Then the read-only Python pane updates automatically (`≤ 150 ms` for up to `100` blocks) to match Sub-spec 1's generated Python **verbatim**, rendered with WCAG 2.2 AA syntax highlighting.
- **AC-3 (Copy Python code & clipboard fallback):** Given valid non-empty Python is displayed, When the learner activates `Copy` (mouse or keyboard), Then the exact generated Python text is copied to the clipboard with visual and assistive-technology confirmation; and When clipboard access fails or is denied, Then a plain-language error notice appears without disrupting the workspace.
- **AC-4 (Incomplete draft checklist & block highlighting):** Given an incomplete or invalid draft (unwired input, floating block, invalid/reserved variable name, cyclic connection, non-integer literal `for` bound, or `> 100` blocks), When the learner edits or triggers `Run`, Then the preview shows a plain-language validation checklist naming offending block(s) (no misleading Python), `Copy` is disabled, clicking or keyboard-activating an issue (or triggering `Run` while invalid) highlights and focuses the offending block(s) on the canvas while keeping any prior run results visible as **Outdated**, and editing/fixing/reloading clears the highlight automatically.
- **AC-5 (Run current draft without saving & auto-open panel):** Given a workspace with unsaved edits (new or loaded saved program), When the learner triggers `Run` (toolbar button, panel button, or `Ctrl/Cmd+Enter`), Then **Code & Run** auto-opens if it was closed (swapping **Saved Programs** on `< 1280px` viewports), execution runs a snapshot of the **current canvas draft** directly, leaves `isDirty` and any saved program record unchanged, shows `Running…` while ignoring duplicate triggers, marks the returned result **Outdated** if the canvas was edited while in flight, and announces completion to assistive technology.
- **AC-6 (Succeeded run: output, empty output & variables):** Given a valid program that succeeds (`"Sum Demo"` printing `5` with `x = 5`, an assignment-only program `total = 4 * 5`, or an empty program), When execution completes, Then the panel shows status `Succeeded`, exact printed output (or `No printed output`), and final variables sorted alphabetically with clean numeric display (`5`, `2.5`, `0`) (or `No variables assigned`).
- **AC-7 (Truncated output display):** Given a valid program that emits more than `1,000` lines or `64 KB`, When execution completes, Then the panel renders the captured early output alongside a prominent truncation badge and truncation notice.
- **AC-8 (Runtime, timeout & resource-limit failures):** Given a valid program that hits a runtime error (e.g., division by zero after printing a line), exceeds the `≤ 5 s` timeout, or hits the memory cap, When execution completes, Then the panel displays `Runtime error`, `Timed out`, or `Resource limit reached`, keeps generated Python and any partial printed output visible, and presents a sanitized plain-language error message free of raw tracebacks or host paths.
- **AC-9 (Outdated badge & Clear/New/Load reset):** Given run results are shown, When the learner edits the canvas, Then the results remain visible with an explicit **Outdated** badge; and When the learner clicks `Clear`, starts `New`, or loads a saved program, Then previous results, the Outdated badge, and block error highlights clear immediately.
- **AC-10 (Safe error handling on unreachable service & policy rejection):** Given `Run` fails due to network failure, server error, or sandbox policy rejection, When the failure returns, Then a plain-language error banner with `Retry` appears (free of stack traces or host paths) while leaving all canvas edits and unsaved state intact.
- **AC-11 (Keyboard parity, input-safe shortcuts & WCAG 2.2 AA):** Given a learner using only the keyboard, When they toggle Code & Run (closing restores focus to the toolbar `Code` toggle if focus was inside the panel), trigger `Run`, copy Python, activate validation issues to jump to offending blocks, and clear results, Then every control is reachable with visible focus rings, `Ctrl/Cmd+J` never fires inside editable inputs or open modals, `Ctrl/Cmd+Enter` never fires inside open modals (allowed inside editable inputs without disturbing typing), `axe-core` reports `0` violations, and all syntax-highlighting tokens, status badges, and block error highlights meet WCAG 2.2 AA contrast (`≥ 4.5:1` text, `≥ 3:1` UI/graphical).

## Points to clarify
- **suposición tomada** — Keyboard shortcuts are `Ctrl/Cmd+Enter` for **Run** and `Ctrl/Cmd+J` to toggle the **Code & Run** panel; both are suppressed inside open modals, and `Ctrl/Cmd+J` is also suppressed inside editable inputs while `Ctrl/Cmd+Enter` stays usable from inputs without interrupting normal typing. *Base:* Familiar IDE/notebook ergonomics with zero collision against Sub-spec 2 (`?`, `Ctrl/Cmd+S`, `Ctrl/Cmd+O`, `C`, `]`/`[`, arrows, `Delete`). *Riesgo:* If different keybindings are preferred, shortcut help and AC-11 tests adjust. *(Validated: held.)*
- **suposición tomada** — On an empty program (`Start` only or zero blocks), `Copy` is disabled while `Run` stays enabled and returns `Succeeded` with empty output and no variables. *Base:* Matches Sub-spec 1's empty-program execution contract while avoiding empty clipboard writes. *Riesgo:* If `Run` should be disabled on empty programs, AC-1 and AC-6 narrow. *(Validated: held.)*
- **suposición tomada** — Previous run results stay visible with an **Outdated** badge after subsequent canvas edits (including when `Run` is attempted on an invalid draft) instead of clearing immediately. *Base:* Lets learners compare a quick edit against the last run output. *Riesgo:* If edits should clear output immediately, AC-4 and AC-9 change. *(Validated: held.)*
- **suposición tomada** — Live Python preview renders instantaneously without a network round-trip on every edit as a read-only learner display mirror verified verbatim against Sub-spec 1's real Go translator via automated parity tests, while authoritative compilation and all execution remain strictly server-side through the Go API (honoring constitution principle 3). *Base:* Guarantees `≤ 150 ms` responsiveness and offline-safe preview while eliminating silent drift via parity checks. *Riesgo:* If strict single-compiler server-only translation is preferred instead (zero client mirror), `plan` adds a preview-only backend operation and debounce behavior. *(Validated: held.)*
- **suposición tomada** — Editing the canvas while a `Run` is still in flight still renders the completed result for the submitted snapshot, immediately marked **Outdated**. *Base:* Never silently drops execution feedback while keeping snapshot honesty. *Riesgo:* If in-flight results should be discarded on edit, AC-5 changes. *(Added in clarify.)*
- **suposición tomada** — Final variables display sorted alphabetically by name with clean numeric formatting (`5`, `2.5`, `0`) matching Sub-spec 1. *Base:* Deterministic, scannable layout for learners. *Riesgo:* If insertion order is preferred, AC-6 changes. *(Added in clarify.)*
- **suposición tomada** — Closing **Code & Run** while keyboard focus is inside the panel moves focus back to the toolbar `Code` toggle button. *Base:* Prevents lost focus on `document.body` per WCAG 2.2 AA ergonomics. *Riesgo:* Low — standard disclosure widget focus restoration. *(Added in clarify.)*
- **decisión diferida** — Two-way Python-to-blocks editing, step-by-step debugging, run history, `.py` file download, and optional challenge extras (`string`, HTTP, `//`, `%`, `and`/`or`/`not`, `while`, functions, languages beyond Python); intentionally deferred out of v1. *(Left deferred.)*

## Clarifications
- **2026-12-18 — Q1 (Auto-open Code & Run on `Run` while closed):** Auto-open the **Code & Run** panel whenever `Run` is triggered via toolbar button or `Ctrl/Cmd+Enter` while collapsed (swapping Saved Programs on `< 1280px` viewports). *Why:* Ensures learners immediately see execution output, variables, or validation errors rather than running silently into a hidden panel.
- **2026-12-18 — Typed handoff outcomes:** All 4 existing `suposición tomada` entries (shortcuts, empty-program Run/Copy, Outdated retention, client-side read-only parity mirror honoring Constitution Principle 3) validated and held; 3 new minor `suposición tomada` entries added (in-flight edit marks returned result Outdated, alphabetical variable sorting, close-panel focus restoration); 1 `decisión diferida` entry left deferred. User approved spec and authorized **autopilot for Stages 3–5** (stopping before PR merge).

