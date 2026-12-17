---
type: spec
title: Spec — Visual Node Editor
description: WHAT and WHY for Sub-spec 2 of draw-flow-challenge — interactive visual block editor, full mouse and keyboard operability, live wiring guardrails, and program save/load management.
tags: [sdd, spec, editor, accessibility, persistence]
timestamp: 2026-12-17T14:29:00Z
topic: sdd
slug: visual-node-editor
branch: feat/visual-node-editor
status: clarified
---

# Spec — Visual Node Editor

> Slug: `visual-node-editor` · Status: clarified · Created: 2026-12-17
> Inherits: [constitution](../constitution.md) · Sub-spec 2 of 3 (builds on [program-model-and-execution](program-model-and-execution.md); followed by Live Code View & Run UI)

## Problem & why
The program persistence and execution capability from [program-model-and-execution.md](program-model-and-execution.md) exists, but learners have no interactive visual workspace to place blocks, edit values inline, wire statement flow and expressions together, and manage saved programs. Without an accessible visual editor operable by both mouse and keyboard, learners cannot author or iterate on visual programs without hand-crafting raw structured payloads.

## Cost of not building it
Learners cannot use the system at all — only developers sending raw payloads directly to the program service could create or load programs. The core visual programming learning goal remains unmet, and Sub-spec 3 (Live Code View & Run UI) has no visual authoring surface to extend.

## The cheapest alternative
Provide a plain text form or raw structured-text editor where users type block lists and wire references manually. That avoids interactive canvas editing, but reintroduces syntax friction, hides spatial control flow and nesting, and defeats the purpose of visual block programming.

## Goals
- Let learners visually assemble, edit inline, reposition, connect, disconnect, and delete programs built from all 9 supported block types (`Start`, `Code Block`, `Number`, `Variable`, `Assign`, `Math`, `If / Else`, `For`, `Output`) on an interactive canvas.
- Deliver 100% mouse-free keyboard operability alongside mouse drag-and-drop, with visible focus indicators, live assistive-technology status announcements, and WCAG 2.2 AA contrast on core controls.
- Prevent structurally impossible connections, duplicate single-slot wires, and oversized graphs (> 100 blocks) live during editing while still letting learners save incomplete work-in-progress drafts.
- Let learners name programs, start fresh (`New`), `Save` (create or update in place), `Save As New` (create a separate saved copy), browse saved programs newest-first, and `Load` any saved program back with its exact layout, inline values, and connections intact — protected against accidental loss of unsaved edits.

## Non-goals / out of scope
- **Live Python code preview, Run button, execution output, and runtime block highlighting** — covered by Sub-spec 3 (keeping Sub-spec 2 focused on authoring and persistence per [D-0004](../decisions.md) and confirmed by user).
- **Program deletion, user accounts, login, or permissions** — single shared workspace without delete in v1 (matching [program-model-and-execution.md](program-model-and-execution.md)).
- **Undo/Redo history and Copy/Paste** — explicitly deferred out of v1.
- **Optional challenge extras** — `string` blocks, HTTP request blocks, integer division (`//`), modulo (`%`), compound boolean operators (`and`, `or`, `not`), `while` loops, user-defined functions, or languages beyond Python.
- **Unrequested extras** — auto-layout engine, minimap, multi-select lasso, block grouping/collapsing, real-time multi-user collaboration, offline local sync, or file import/export.

## Users & context
- **Programming learner:** Builds and edits numeric logic programs on desktop using mouse, keyboard, or both, saves incomplete drafts mid-exercise, and reloads previous programs to keep learning.
- **Challenge evaluator:** Verifies all 9 block types, inline editing, live port-wiring guardrails, 100% keyboard-only operability, focus/contrast accessibility, and save/update/save-as-new/list/load persistence across browser reloads.

## What the user can do
Any learner or evaluator in the single shared workspace (no login required), starting on a fresh canvas pre-seeded with one starter `Start` block (or on any loaded saved program), can:
- Add any of the 9 supported block types (`Start`, `Code Block`, `Number`, `Variable`, `Assign`, `Math`, `If / Else`, `For`, `Output`) from the block palette by mouse click, drag-and-drop, or keyboard activation, up to the 100-block limit.
- Edit each block's configurable fields inline directly on the block (variable name, numeric value, math operator `+ - * /`, comparison operator `== != < <= > >=`, loop variable, and optional inline literal fallbacks when a value port is unwired).
- Select, focus-navigate across, reposition, and delete blocks using either mouse or keyboard alone.
- Connect compatible ports (statement flow outputs to statement flow inputs; expression value outputs to expression value inputs) and disconnect existing wires using either mouse drag/click or a keyboard-only port-wiring flow.
- Pan the canvas, zoom in/out, reset the view, and open or dismiss a keyboard shortcuts help reference.
- Edit the program name (1–120 trimmed characters), start a fresh workspace (`New`), `Save` (create when unsaved or update the currently loaded program in place), `Save As New` (create a separate saved copy without overwriting the original), open/close the Saved Programs panel, and `Load` any saved program onto the canvas — with a confirmation prompt before discarding unsaved edits.

No user is allowed to:
- Wire incompatible ports (statement flow ↔ expression value), wire a block to itself, create a connection cycle, or attach multiple wires to a single-slot port.
- Add more than 100 blocks to the canvas.
- Delete saved programs, run Python code from this sub-spec (deferred to Sub-spec 3), or isolate private per-user workspaces (single shared workspace in v1).

## What result they get
- **Reference workspace layout (approved structural sketch):**
  ```text
  ┌──────────────────────────────────────────────────────────────────────────────┐
  │ [Program Name input] [• Unsaved] [New] [Save] [Save As New] [- 100% +] [?] [Saved ▾] │
  ├────────────────┬──────────────────────────────────────────────┬──────────────┤
  │ Block Palette  │              Interactive Canvas              │ Saved        │
  │ (N / 100)      │                                              │ Programs     │
  │                │   ┌─────────┐       ┌────────────────────┐   │ (collapsible │
  │ Flow           │   │  Start  ├──next─┤in  Assign          │   │  drawer,     │
  │ • Start        │   └─────────┘       │    name: [ x     ] │   │  newest      │
  │ • Code Block   │                     │  value ◄── [2 + 3] │   │  first)      │
  │ • If / Else    │                     └─────────┬──────────┘   │ • Sum Demo   │
  │ • For          │                               │ next         │ • Loop Ex 1  │
  │                │                     ┌─────────▼──────────┐   │              │
  │ Statements &   │                     │in  Output          │   │              │
  │ Values         │                     │  value ◄── [ x   ] │   │              │
  │ • Assign       │                     └────────────────────┘   │              │
  │ • Output       │                                              │              │
  │ • Number       │  [Status / Live announcement bar]            │              │
  │ • Variable     │                                              │              │
  │ • Math         │                                              │              │
  └────────────────┴──────────────────────────────────────────────┴──────────────┘
  ```
- **Reference authoring & round-trip example:** Given a learner who builds `x = 2 + 3; print(x)` on the canvas (using mouse or keyboard alone), names it `"Sum Demo"`, and triggers `Save`:
  - The editor confirms the save, clears the unsaved indicator, and lists `"Sum Demo"` at the top of the Saved Programs panel.
  - After reloading the page and selecting `"Sum Demo"` from Saved Programs, every block appears at its saved position with its exact inline field values and exact port connections intact, ready for Sub-spec 1's execution contract with zero data loss.
- **Guardrail & error feedback:**
  - Attempting an invalid wire, adding a second `Start` block while one exists, or adding a 101st block leaves the canvas valid and announces a plain-language reason visually and to assistive technology.
  - Triggering `New` or `Load` while unsaved edits exist displays a confirmation dialog (`Discard changes` / `Cancel`) before replacing the canvas.
  - Persistence or connectivity failures show a non-destructive error banner with a retry option and never wipe the learner's canvas edits.

## What it must respect
Inherited from [constitution.md](../constitution.md) (v1.0.0), [decisions.md](../decisions.md), [REVIEW.md](../../../../REVIEW.md), and [program-model-and-execution.md](program-model-and-execution.md):
- **Workspace boundary & ratified stack** ([constitution.md](../constitution.md) principles 1, 7; [D-0001](../decisions.md)): the visual editor lives under `frontend/` using the ratified project stack (technical architecture belongs to `plan`).
- **Exact fidelity with Sub-spec 1's visual program contract** ([D-0004](../decisions.md), [D-0005](../decisions.md)): all 9 block kinds, inline fields, port names, and block positions round-trip losslessly with Sub-spec 1's persistence and execution contract (incomplete drafts allowed on save; max 100 blocks; trimmed program name 1–120 chars; duplicate names permitted; last-write-wins update semantics).
- **Keyboard & mouse operability + WCAG 2.2 AA contrast** ([constitution.md](../constitution.md) principle 14): every core authoring, wiring, and save/load flow works 100% mouse-free with visible focus indicators and ≥ 4.5:1 normal-text contrast (≥ 3:1 UI/graphical contrast) on core controls, labels, ports, and status text.
- **Quality bar & coverage floor** ([constitution.md](../constitution.md) principles 4–6): formatter and linter pass with zero errors/warnings, strict type checking passes cleanly, and automated tests achieve ≥ 80% line coverage on the bidirectional graph/program conversion layer.
- **Safe error presentation** ([constitution.md](../constitution.md) principle 8): only plain-language messages appear to the learner — never raw stack traces, host paths, or internal server payloads.
- **Branch-and-PR workflow & authorship** ([constitution.md](../constitution.md) principles 9–11): all changes land on a branch off `main` via pull request using gitmoji + Conventional Commits authored solely by the human git user.

## How it proves it
- Automated unit tests achieving ≥ 80% line coverage on the bidirectional conversion and wiring-guardrail layer across all 9 block types, nested structures, saved positions, externally created programs without positions, incomplete drafts, and invalid-wire rejections.
- Automated component and interaction tests verifying every acceptance criterion (`AC-1` through `AC-12`): mouse and 100% keyboard-only authoring (add, navigate, nudge, edit inline, connect/disconnect ports, delete), live port and 100-block guardrails, unsaved-changes discard confirmation, `New` / `Save` / `Save As New` / `List` / `Load`, viewport navigation, shortcuts help, and non-destructive error handling.
- Automated accessibility verification covering keyboard traversal, focus preservation, live status announcements, and WCAG 2.2 AA contrast ratios on core controls.
- End-to-end persistence verification against the live Sub-spec 1 program service proving a saved program reloads verbatim and executes cleanly through Sub-spec 1.
- Persistent evidence: test execution logs, coverage report, lint/typecheck output, accessibility checks, and save/reload/run transcript recorded in `02-DOCS/wiki/sdd/verifications/visual-node-editor-<date>.md`.

## Behaviour
- **Main paths:**
  - **Initial workspace:** Opening the editor lands on a ready-to-edit canvas pre-seeded with one starter `Start` block, an editable Program Name field, no unsaved indicator until the learner edits, a live block counter (`1 / 100`), the 9-block palette, and a collapsible Saved Programs panel that starts **collapsed** on initial load (opened via toolbar toggle or keyboard shortcut).
  - **Adding blocks (mouse & keyboard):** Clicking, dragging, or keyboard-activating any of the 9 block types from the palette places a new block at the drop location (or a non-overlapping canvas position), focuses it for immediate editing, updates the block counter, and marks the workspace as having unsaved changes.
  - **Block fields & port structure:** Every block clearly distinguishes statement-flow ports from expression-value ports visually and via accessible labels, with inline editable controls:
    - `Start`: outgoing `next` flow port.
    - `Code Block`: incoming `in` flow port; outgoing `body` and `next` flow ports.
    - `Number`: inline numeric value field; outgoing `value` expression port.
    - `Variable`: inline variable name field; outgoing `value` expression port.
    - `Assign`: incoming `in` and outgoing `next` flow ports; inline variable name field; incoming `value` expression port (with inline literal fallback when unwired).
    - `Math`: inline operator selector (`+`, `-`, `*`, `/`); incoming `left` and `right` expression ports (with inline literal fallbacks when unwired); outgoing `value` expression port.
    - `If / Else`: incoming `in` flow port; inline comparison operator selector (`==`, `!=`, `<`, `<=`, `>`, `>=`); incoming `left` and `right` expression ports (with inline literal fallbacks when unwired); outgoing `then`, `else`, and `next` flow ports.
    - `For`: incoming `in` flow port; inline loop variable name field; incoming `from` and `to` expression ports (with inline literal fallbacks when unwired); outgoing `body` and `next` flow ports.
    - `Output`: incoming `in` and outgoing `next` flow ports; incoming `value` expression port (with inline literal fallback when unwired).
    - When a value port becomes wired to an expression block, its inline literal input visually shows as overridden by the incoming wire; disconnecting the wire restores inline editing.
  - **Navigating, moving & deleting blocks:** Learners reposition blocks by mouse drag or keyboard arrow nudging (with a larger-step modifier), cycle keyboard focus across blocks, enter a block to edit inline fields and return focus to the block container, and delete the selected/focused block (along with all attached wires) via mouse or keyboard without losing focus.
  - **Connecting & disconnecting ports (mouse & keyboard):**
    - With a mouse, learners drag from an outgoing port to a compatible incoming port to create a wire, and remove an existing wire to disconnect it.
    - With a keyboard alone, learners activate a port-connection workflow from a focused block to choose an outgoing port and a compatible target block/port to connect, or pick an existing wire on that block to disconnect — with visual highlighting and live assistive-technology announcements throughout.
  - **Viewport & shortcuts help:** Learners pan, zoom in/out, reset the view, and open/close a keyboard shortcuts reference (dismissible with `Escape`).
  - **Save, Save As New, New, List & Load:**
    - `Save` validates the trimmed program name (1–120 chars). For a new unsaved workspace, it saves a new program, binds the workspace to its identifier, clears the unsaved indicator, refreshes Saved Programs (placing it at the top), and announces success. For a loaded saved program, `Save` updates that same program in place (same identifier, refreshed timestamp).
    - `Save As New` always creates a distinct saved copy with a new identifier, switches the active workspace to that new copy, refreshes Saved Programs, and leaves the original saved program untouched.
    - Opening Saved Programs lists all saved programs ordered most-recently-updated first (name and last-updated time).
    - Selecting a saved program loads its name, blocks, positions, inline fields, and wires verbatim onto the canvas, clears the unsaved indicator, and announces the loaded program.
    - `New` resets the workspace to an unnamed canvas with a single starter `Start` block and no active saved-program identifier.
- **Edge cases:**
  - **Unsaved changes guard:** Triggering `New` or selecting any saved program (including reloading the currently active program) while unsaved edits exist opens a confirmation dialog (`Discard changes` / `Cancel`). Confirming proceeds and clears the unsaved indicator; canceling or pressing `Escape` keeps the canvas intact and returns focus to the triggering control. With no unsaved edits, `New` and `Load` proceed immediately without prompting. Closing or refreshing the browser tab while unsaved edits exist triggers the browser's native leave-page confirmation.
  - **Incomplete drafts on save:** Saving a canvas with empty fields, unconnected floating blocks, or zero blocks succeeds and loads back verbatim.
  - **Single `Start` guardrail during editing:** Adding a second `Start` block while one exists on canvas is prevented with a clear status announcement; deleting the existing `Start` re-enables adding one; externally saved drafts containing multiple `Start` blocks still load verbatim.
  - **Port multiplicity:** Statement flow outputs (`next`, `body`, `then`, `else`), statement flow inputs (`in`), and expression value inputs (`value`, `left`, `right`, `from`, `to`) each accept at most 1 wire. Expression value outputs (`number.value`, `variable.value`, `math.value`) may fan out to multiple expression inputs.
  - **Exact 100-block limit:** Adding the 100th block succeeds (`100 / 100`); attempting to add a 101st block is blocked with a clear announcement.
  - **Duplicate program names:** Two saved programs with identical names stay distinct in Saved Programs (differentiated by timestamp/order).
  - **Empty Saved Programs catalog:** Displays an inviting empty-state message rather than an error.
  - **Externally saved programs without block positions:** Assigned a readable non-overlapping layout automatically on load.
  - **In-flight persistence guard:** While a save or load is running, action buttons show busy state and ignore duplicate triggers.
- **Error paths:**
  - **Blank or > 120-character program name on Save / Save As New:** Prevents saving, moves focus to the Program Name field, and displays an inline validation message.
  - **Incompatible port wire, self-loop, cycle, or occupied single-slot port:** Rejects the wire, leaves existing wires intact, and announces a plain-language reason visibly and to assistive technology.
  - **101st block attempt:** Blocks creation and announces the 100-block limit without modifying existing blocks.
  - **Persistence unreachable or server error (`Save`, `Save As New`, `List`, `Load`):** Shows a plain-language error banner with a retry option and never wipes or corrupts the learner's canvas edits or unsaved state.
  - **Missing program on Load:** Shows a clear "program not found" message, refreshes the Saved Programs list, and keeps the current canvas intact.
  - **Never revealed:** Raw stack traces, internal server paths, or unformatted technical error payloads never appear in the UI.

## Acceptance criteria
- **AC-1 (Initial landing state):** Given a learner opens the editor, When the workspace loads, Then they see a ready-to-edit canvas pre-seeded with one `Start` block, a `1 / 100` block counter, the 9-block palette, the top toolbar (`Program Name`, `New`, `Save`, `Save As New`, zoom/reset, shortcuts help, Saved Programs toggle), the Saved Programs drawer initially collapsed, and no unsaved-changes indicator.
- **AC-2 (All 9 block types & inline editing):** Given the canvas workspace, When the learner adds each of the 9 supported block types (`Start`, `Code Block`, `Number`, `Variable`, `Assign`, `Math`, `If / Else`, `For`, `Output`) and edits their inline fields (numeric value, variable name, math operator `+ - * /`, comparison operator `== != < <= > >=`, loop variable, inline literal fallbacks), Then each block displays its expected ports, retains the edited values, and marks the workspace as having unsaved changes.
- **AC-3 (Port wiring, fan-out & override state):** Given compatible blocks on the canvas, When the learner connects statement flow ports and expression value ports (by mouse drag or keyboard port-wiring mode), Then valid wires attach, wired value ports visually indicate they are overridden by the incoming wire, expression outputs can fan out to multiple expression inputs, and disconnecting a wire removes it and restores inline literal editing.
- **AC-4 (100% mouse-free keyboard authoring):** Given a learner using only the keyboard (zero pointer input), When they add blocks from the palette, cycle focus across blocks, nudge block positions with arrow keys, edit inline fields, connect and disconnect ports, delete a block, name the program, save it, and load a saved program from Saved Programs, Then every action completes with visible focus indicators, no lost or trapped focus, and live assistive-technology status announcements.
- **AC-5 (Live port-wiring & single-`Start` guardrails):** Given blocks on the canvas, When the learner attempts to wire a flow port to a value port, wire a block to itself, create a wire cycle, attach a second wire to an occupied single-slot port, or add a second `Start` block while one exists, Then the invalid action is rejected, existing blocks and wires stay intact, and a plain-language reason is announced visibly and to assistive technology.
- **AC-6 (100-block limit):** Given a canvas containing 100 blocks (`100 / 100`), When the learner attempts to add a 101st block (by mouse or keyboard), Then the block is not added, the counter remains `100 / 100`, and a plain-language limit notice is announced.
- **AC-7 (`Save`, update in place & `Save As New`):** Given an unsaved program named `"Sum Demo"` with connected blocks, When the learner triggers `Save`, Then it saves as a new program, clears the unsaved indicator, and appears at the top of Saved Programs; When they edit a block and trigger `Save`, Then the same saved program updates in place (same identifier, refreshed timestamp); and When they trigger `Save As New`, Then a distinct copy is created under a new identifier while the original remains unchanged.
- **AC-8 (Permissive draft save & lossless reload round-trip):** Given a saved program (either complete like `x = 2 + 3; print(x)` or an incomplete draft with blank fields and floating blocks), When the learner reloads the page and loads that program from Saved Programs, Then the name, every block's type, position, inline fields, and port connections restore verbatim (and a valid complete program executes cleanly through Sub-spec 1's program service).
- **AC-9 (Unsaved-changes discard guard on `New`, `Load` & tab leave):** Given a workspace with unsaved edits, When the learner triggers `New` or selects a program in Saved Programs, Then a confirmation dialog (`Discard changes` / `Cancel`) opens; canceling or pressing `Escape` keeps the canvas intact and restores focus; confirming proceeds and clears the unsaved indicator; closing/refreshing the browser tab with unsaved edits invokes the browser leave-page guard; and with no unsaved edits, `New`, `Load`, and tab navigation proceed without prompting.
- **AC-10 (Invalid name & non-destructive persistence error handling):** Given a workspace with unsaved edits, When the learner triggers `Save` or `Save As New` with a blank or > 120-character name, Then saving is blocked with focus moved to Program Name and an inline validation message; and When persistence is unreachable or fails on `Save`, `List`, or `Load`, Then a plain-language error banner with retry appears (free of stack traces or host paths) while leaving all canvas edits intact.
- **AC-11 (Viewport controls, shortcuts help & WCAG 2.2 AA contrast):** Given an active canvas, When the learner zooms in/out, resets the view, pans, and opens/closes the keyboard shortcuts reference (`Escape` dismisses), Then viewport state updates and resets cleanly; and core controls, block labels, port badges, and status messages meet WCAG 2.2 AA contrast (≥ 4.5:1 normal text, ≥ 3:1 UI/graphical elements) with visible focus rings.
- **AC-12 (Bidirectional conversion fidelity & coverage):** Given the canvas-to-program conversion layer, When automated tests cover all 9 block kinds, nested control flow, saved positions, externally saved programs lacking positions, incomplete drafts, and connection guardrails, Then conversion is lossless in both directions and achieves ≥ 80% line coverage.

## Points to clarify
- **suposición tomada** — Only one `Start` block can be added interactively while one exists on canvas (externally saved drafts with multiple `Start` blocks still load verbatim). *Base:* Beginners rarely intend two entry points and Sub-spec 1 rejects multiple `Start` blocks at run time. *Riesgo:* If free placement of multiple `Start` blocks is desired during editing, AC-5 changes. *(Validated: held.)*
- **suposición tomada** — Wiring into an already-occupied single-slot port rejects the new wire rather than silently replacing the existing wire. *Base:* Prevents accidental disconnects while dragging or keyboard-wiring. *Riesgo:* If silent replace is preferred for faster rewiring, AC-5 and wiring behaviour change. *(Validated: held.)*
- **suposición tomada** — Inline literal fallback values on value ports are preserved in block state while a wire overrides them and reappear if the wire is disconnected (outgoing program prioritizes the wire). *Base:* Prevents losing typed literals when experimenting with connections. *Riesgo:* If connecting a wire should clear inline literals immediately, block state and AC-3 change. *(Validated: held.)*
- **suposición tomada** — Keyboard shortcuts (e.g., `?` for help, `Ctrl/Cmd+S` for Save, `Arrow`/`Shift+Arrow` for block nudging, `Delete`/`Backspace` for removing a focused block, and a dedicated key to enter port-wiring mode) only fire when focus is outside text/number inputs so inline typing is never intercepted. *Base:* Standard accessible canvas ergonomics. *Riesgo:* If specific fixed keybindings are required, shortcut help and AC-4 tests adjust. *(Validated: held.)*
- **suposición tomada** — Closing or refreshing the browser tab with unsaved edits invokes the browser's standard leave-page confirmation in addition to the in-app `New`/`Load` discard dialog. *Base:* Completes unsaved-work protection across both in-app and browser navigation. *Riesgo:* If silent reload is preferred, AC-9 narrows to in-app navigation only. *(Validated: held.)*
- **decisión diferida** — Live Python code preview, Run button, execution output/variables display, and run-time block error highlighting; intentionally deferred to Sub-spec 3. *(Left deferred.)*
- **decisión diferida** — Undo/Redo history, Copy/Paste, program deletion, user accounts, and optional challenge extras (`string`, HTTP blocks, other languages); intentionally deferred out of v1. *(Left deferred.)*

## Clarifications
- **2026-12-17 — Q1 (Saved Programs drawer initial state):** Start with the Saved Programs drawer **collapsed** on initial load (opened on demand via toolbar toggle or keyboard shortcut). *Why:* Maximizes interactive canvas space on first load and leaves clean workspace room for Sub-spec 3's Live Code & Run pane.
- **2026-12-17 — Typed handoff outcomes:** 5 `suposición tomada` entries (single interactive `Start`, reject-not-replace occupied single-slot ports, preserve inline fallbacks under wires, input-safe keyboard shortcuts, and browser tab-leave confirmation when dirty) validated and held; 2 `decisión diferida` entries (Sub-spec 3 Live Code/Run; out-of-v1 Undo/Redo, Copy/Paste, delete, auth, optional extras) left deferred.

