---
type: plan
title: Plan — Visual Node Editor
description: Structure-level implementation plan and ordered task list for Sub-spec 2 — Vue 3 + TypeScript + DrawFlow visual node editor, canonical graph guardrails, 100% keyboard parity, WCAG 2.2 AA accessibility, and program persistence UI.
tags: [sdd, plan, vue, typescript, drawflow, accessibility]
timestamp: 2026-12-17T14:40:00Z
topic: sdd
slug: visual-node-editor
status: approved
---

# Plan — Visual Node Editor

> Spec: [../specs/visual-node-editor.md](../specs/visual-node-editor.md) · Constitution: [../constitution.md](../constitution.md) · Status: approved (autopilot)
> Last updated: 2026-12-17 (reconciled against `analyze` findings F-1..F-7)

## 0. Global Constraints

- **Frontend stack & workspace:** Vue 3 + TypeScript (`"strict": true`, `"noUncheckedIndexedAccess": true`, `vue-tsc --noEmit`) + Vite + DrawFlow (`jerosoler/Drawflow`), managed with `pnpm` on Node 22 (`pnpm-lock.yaml` committed) strictly under `frontend/`. Backend under `backend/` remains untouched in Sub-spec 2; local dev connects via Vite `/api` proxy (`http://localhost:8081`, overridable via `VITE_API_TARGET`).
- **Canonical Sub-spec 1 program contract (verbatim):**
  - 9 `NodeKind` values: `"start"`, `"code_block"`, `"number"`, `"variable"`, `"assign"`, `"math"`, `"if_else"`, `"for"`, `"output"`.
  - `Node` (TS alias `GraphNode`): `{ id: string, kind: NodeKind, data: NodeData, position?: { x: number, y: number } }`.
  - `NodeData`: `{ value?: number, name?: string, operator?: string, left?: number, right?: number, from?: number, to?: number }`.
  - `Edge` (TS alias `GraphEdge`): `{ id: string, source: string, source_port: string, target: string, target_port: string }`.
  - `Graph`: `{ nodes: GraphNode[], edges: GraphEdge[] }`.
  - `Program`: `{ id: string, name: string, graph: Graph, created_at: string, updated_at: string }` (`created_at`/`updated_at` are RFC3339 ISO-8601 strings; snake_case keys match `backend/internal/program/model.go` verbatim).
  - `ProgramSummary`: `{ id: string, name: string, created_at: string, updated_at: string }`.
  - Ports & families:
    - Statement flow outputs (max 1 outgoing edge each): `start.next`, `code_block.body`, `code_block.next`, `assign.next`, `if_else.then`, `if_else.else`, `if_else.next`, `for.body`, `for.next`, `output.next`.
    - Statement flow inputs (max 1 incoming edge each): `code_block.in`, `assign.in`, `if_else.in`, `for.in`, `output.in`.
    - Expression value outputs (unlimited fan-out to compatible value inputs): `number.value`, `variable.value`, `math.value`.
    - Expression value inputs (max 1 incoming edge each; inline numeric fallback preserved in `NodeData` while overridden by wire): `assign.value`, `math.left`, `math.right`, `if_else.left`, `if_else.right`, `for.from`, `for.to`, `output.value`.
  - Supported operators: Math `+`, `-`, `*`, `/` only; Comparison `==`, `!=`, `<`, `<=`, `>`, `>=` only.
  - Hard caps: max `100` blocks (`101` rejected live); trimmed program name `1..120` characters; duplicate program names permitted; incomplete drafts allowed on save; single interactive `Start` block guardrail during editing (externally saved drafts with multiple `Start` blocks load verbatim).
- **REST persistence endpoints (consumed verbatim from Sub-spec 1):**
  - `GET /api/v1/programs` → `200 { programs: ProgramSummary[] }` (newest `updated_at` first).
  - `GET /api/v1/programs/{id}` → `200 Program` | `404 { error }`.
  - `POST /api/v1/programs` `{ name, graph }` → `201 Program` | `400/422 { error }`.
  - `PUT /api/v1/programs/{id}` `{ name, graph }` → `200 Program` | `400/404/422 { error }`.
  - Error envelope: `{ "error": { "code": string, "message": string, "details"?: [{ "block_id"?: string, "code": string, "message": string }] } }`. Never reveal raw stack traces, host paths, or unformatted technical error payloads in UI.
- **UX & Accessibility floor (WCAG 2.2 AA):**
  - 100% mouse-free keyboard authoring (add, cycle focus, arrow/Shift+arrow nudge, inline edit, keyboard port-wiring & disconnect, delete without losing focus, `New`/`Save`/`Save As New`/Saved Programs load, zoom/reset, shortcuts help).
  - Input-safe global shortcuts (`?` for shortcuts help, `Ctrl/Cmd+S` for Save, `Ctrl/Cmd+O` to toggle Saved Programs drawer, `Arrow` `16px` / `Shift+Arrow` `48px` for block nudging, `Delete`/`Backspace` for removing focused block, `C` for port-wiring dialog, `]` / `[` to cycle canvas blocks) never intercept typing inside `<input>`/`<select>`/`<textarea>`.
  - Saved Programs drawer starts **collapsed** on initial load.
  - Visible `:focus-visible` ring (`>= 3:1` contrast), interactive target size `>= 28px × 28px` (exceeding WCAG 2.2 AA `24px × 24px` floor), contrast `>= 4.5:1` for normal text and `>= 3:1` for UI/graphical elements, never color alone (pair color with shape/label/icon), polite/assertive ARIA live announcements, focus trapping + `Escape` dismissal + trigger focus restoration on all dialogs.
  - Browser `beforeunload` warning active whenever `isDirty === true`, plus in-app discard confirmation dialog for `New` and `Load`.
- **Quality & coverage floor:** `eslint` + `prettier --check` pass with zero errors and zero warnings; `vue-tsc --noEmit` and `vite build` pass cleanly; Vitest passes with `>= 80%` line coverage on `frontend/src/domain/` (graph/AST conversion & guardrails); existing `backend/scripts/verify.sh` remains green.
- **Git & authorship:** Feature branch `feat/visual-node-editor` off `main`, gitmoji + Conventional Commits, authored solely by `Christian`, zero AI trailers or footers.

## 1. Context & constraints

- **Acceptance criteria shaping the design:** spec §Acceptance `AC-1` through `AC-12` (initial landing with collapsed drawer & starter `Start`, all 9 block types + inline editing, mouse & keyboard port wiring + fan-out + wired-override state, 100% mouse-free keyboard authoring, live port/cycle/single-`Start` guardrails, 100-block limit, `Save`/`Update`/`Save As New`, permissive draft save + lossless reload round-trip, unsaved-changes guard on `New`/`Load`/tab leave, invalid name & non-destructive persistence error handling, viewport controls + shortcuts help + WCAG 2.2 AA contrast, `>= 80%` coverage on bidirectional conversion).
- **Non-functional bars:** WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` UI) and keyboard parity (`constitution` #14); strict TypeScript & zero-warning lint/format (`constitution` #4–5); `>= 80%` line coverage on AST/graph conversion (`constitution` #6).
- **Constitution & decisions in play:** Stack canon (`constitution` #1, #7, `D-0001`), JSON error shape (`constitution` #8), 3-sub-spec decomposition (`D-0004`), backend contract (`D-0005`), Sub-spec 2 contract & Approach 1 (`D-0007`), frontend architecture seam (`D-0008`).
- **Out of scope (must not creep in):** Live Python code preview, Run button, output/variables panel, runtime error highlighting (Sub-spec 3); Undo/Redo, Copy/Paste, program deletion, user auth/accounts, `string`/HTTP/`//`/`%`/`and`/`or`/`not`/`while`/functions, auto-layout engine, minimap, multi-select lasso, file import/export.

## 2. Architecture

```text
[ App.vue + Global Shortcuts + beforeunload Guard ] (internal)
   |                 |                    |                    |
   v                 v                    v                    v
[ EditorToolbar ] [ BlockPalette ] [ DrawflowCanvas ]  [ SavedProgramsDrawer ]
                                      |          |        [ Dialogs & StatusBar ]
                                      v          v
                           [ DrawflowAdapter ] [ BlockNodeCard ]
                           (jerosoler/Drawflow)  (inline fields, ports, keyboard)
                                      \          /
                                       v        v
                       [ useEditorWorkspace (single source of truth) ] (internal)
                                   |                |
                                   v                v
                 [ domain/ (pure TS) ]      [ api/programClient ] (internal)
                 - programModel                     |  HTTP JSON (/api/v1/programs)
                 - guardrails                       v
                 - drawflowCodec         [ Sub-spec 1 Go Backend ] (external)
```

- **`frontend/src/domain/`** (internal, pure TS, zero framework/DOM dependencies) — Owns canonical `Graph`/`Node`/`Edge`/`Program` types, the 9-block catalog (`BLOCK_CATALOG`), live authoring guardrails (`canAddBlock`, `validateConnection`, `listCompatibleTargets`, `validateProgramName`), and lossless bidirectional DrawFlow codec + non-overlapping fallback layout (`drawflowCodec`).
- **`frontend/src/api/`** (internal) — Typed `ProgramApiClient` interface and `fetch`-based `HttpProgramClient` mapping Sub-spec 1 REST responses and normalizing HTTP/network failures into safe plain-language `ClientError` objects.
- **`frontend/src/state/`** (internal) — `useEditorWorkspace` reactive workspace state and action orchestrator enforcing guardrails, dirty tracking, discard confirmation, in-flight busy locking, keyboard focus/nudge/wiring workflows, viewport zoom/pan, and live ARIA announcements.
- **`frontend/src/canvas/`** (internal) — Thin `DrawflowAdapter` wrapping `jerosoler/Drawflow` lifecycle, drag/pan/zoom/wire events, and deterministic sync from/to canonical `Graph` without leaking DrawFlow numeric IDs or positional slot strings upward.
- **`frontend/src/components/`** (internal) — Semantic, WCAG 2.2 AA Vue 3 components: `EditorToolbar`, `BlockPalette`, `DrawflowCanvas`, `BlockNodeCard`, `KeyboardWiringDialog`, `SavedProgramsDrawer`, `DiscardConfirmDialog`, `ShortcutsHelpDialog`, `StatusAnnouncementBar`.
- **`frontend/src/styles/`** (internal) — Design tokens (`tokens.css`) and base styles guaranteeing WCAG 2.2 AA contrast ratios, visible focus rings, and `>= 28px` touch/click target sizes.
- **Sub-spec 1 Go Backend** (external) — Already shipped REST service under `backend/` (`/api/v1/programs`).

**Top architectural decision (`D-0008`):** Keep Sub-spec 1's canonical `Graph` inside `useEditorWorkspace` as the **single source of truth**, with DrawFlow (`jerosoler/Drawflow`) driven through a pure codec (`drawflowCodec`) and a thin `DrawflowAdapter` seam, rather than letting DrawFlow's opaque numeric-ID DOM state own the application data. Chosen because it guarantees 100% lossless Sub-spec 1 round-trips (`AC-8`, `AC-12`), ensures mouse drag-wiring and 100% keyboard port-wiring enforce the exact same pure `guardrails` rules (`AC-3`, `AC-4`, `AC-5`), achieves high deterministic unit test coverage (`>= 80%`) on pure TypeScript domain code, and leaves clean seams for Sub-spec 3 to observe `workspace.graph` directly for live Python code generation.

## 3. Interfaces & contracts

### Domain Model & Guardrails (`frontend/src/domain/programModel.ts`, `guardrails.ts`)
```text
BLOCK_CATALOG: Readonly<Record<NodeKind, BlockSpec>>
  - BlockSpec: { kind, label, category: "flow" | "statement" | "value",
                 inputs: PortSpec[], outputs: PortSpec[], defaultData(): NodeData }
  - defaultData(): math -> { operator: "+" }, if_else -> { operator: "==" }, all other kinds -> {}
    (empty/cleared numeric inputs map to undefined, never NaN, preserving permissive drafts)
  - PortSpec: { name, label, family: "flow" | "value", maxConnections: 1 | null }

createStarterGraph() -> Graph
  - returns { nodes: [{ id: "start-1", kind: "start", data: {}, position: { x: 80, y: 120 } }], edges: [] }

canAddBlock(graph: Graph, kind: NodeKind) -> GuardrailResult
  - GuardrailResult: { ok: true } | { ok: false, code: "max_nodes_exceeded" | "duplicate_start", message: string }
  - rejects when graph.nodes.length >= 100 or (kind === "start" && graph already has a "start" node)

validateConnection(graph: Graph, candidate: { source: string, source_port: string, target: string, target_port: string }) -> ConnectionCheck
  - ConnectionCheck: { ok: true } | { ok: false, code: "self_loop" | "unknown_node" | "unknown_port" | "incompatible_ports" | "port_occupied" | "duplicate_edge" | "cycle_detected", message: string }
  - enforces: source != target; source_port in source outputs; target_port in target inputs; matching family (flow==flow or value==value); single-slot multiplicity on flow outputs, flow inputs, value inputs; unlimited fan-out on value outputs (but no duplicate identical edge); acyclic directed graph via DFS

listCompatibleTargets(graph: Graph, sourceId: string, sourcePort: string) -> Array<{ targetId: string, targetPort: string, label: string }>
  - returns every (targetId, targetPort) pair where validateConnection(...).ok === true

validateProgramName(raw: string) -> { ok: true, trimmed: string } | { ok: false, message: string }
  - trims whitespace; rejects empty or > 120 characters (code-point length)
```

### Bidirectional DrawFlow Codec (`frontend/src/domain/drawflowCodec.ts`)
```text
portToDrawflowSlot(kind: NodeKind, direction: "in" | "out", portName: string) -> string | null
drawflowSlotToPort(kind: NodeKind, direction: "in" | "out", slot: string) -> string | null
  - maps semantic port names <-> DrawFlow positional slots ("input_1".."input_n", "output_1".."output_m") using BLOCK_CATALOG order

graphToDrawflow(graph: Graph) -> { exportData: DrawflowExportData, canonicalToDfId: Record<string, string>, dfToCanonicalId: Record<string, string> }
  - deterministic 1..N numeric ID assignment; synthesizes readable non-overlapping { x, y } when node.position is omitted
  - preserves canonical node.id, kind, full NodeData, and an outgoing edgeIds map (keyed by `${sourcePort}->${targetDfId}:${targetSlot}`) inside DrawFlow node.data

drawflowToGraph(exportData: DrawflowExportData) -> Graph
  - lossless inverse restoring exact canonical node.id, kind, NodeData (including inline literal fallbacks), { x, y } positions, and semantic edges (restoring external edge.id from source metadata when present, falling back to createEdgeId)
```

### Persistence API Client (`frontend/src/api/programClient.ts`)
```text
ProgramApiClient:
  listPrograms() -> Promise<ProgramSummary[]>
  getProgram(id: string) -> Promise<Program>
  createProgram(name: string, graph: Graph) -> Promise<Program>
  updateProgram(id: string, name: string, graph: Graph) -> Promise<Program>

ClientError extends Error:
  kind: "validation" | "not_found" | "network" | "server"
  code: string
  message: string        // safe plain-language message, never raw stack traces or host paths
  status?: number
  details?: ValidationIssue[]
```

### Workspace State Engine (`frontend/src/state/useEditorWorkspace.ts`)
```text
BannerError: { message: string, canRetry: boolean }

useEditorWorkspace(client: ProgramApiClient) -> EditorWorkspace
  State (readonly refs/computed):
    programId, programName, graph, isDirty, selectedNodeId, zoom, pan,
    savedPrograms, isDrawerOpen (default false), isLoadingList, isBusy,
    nameError, bannerError, liveAnnouncement, pendingDiscard, isShortcutsOpen,
    wiringSession, blockCount, canAddMore, hasStartBlock

  Actions:
    addBlock(kind, pos?) -> GraphNode | null
    updateNodeData(nodeId, patch) -> void
    moveNode(nodeId, pos) -> void
    nudgeSelectedNode(dx, dy) -> void
    deleteNode(nodeId) -> void
    connectPorts(sourceId, sourcePort, targetId, targetPort) -> boolean
    disconnectEdge(edgeId) -> void
    selectNode(nodeId | null) / cycleFocusNode(direction: 1 | -1) -> void
    openWiringSession(nodeId) / closeWiringSession() -> void
      - KeyboardWiringDialog exposes both outgoing target connections (listCompatibleTargets) and ALL attached edges (incoming + outgoing) on nodeId for keyboard disconnection
    setProgramName(name) -> void
      - marks isDirty = true when different from the clean baseline name
    requestNewProgram() / requestLoadProgram(id) / confirmDiscard() / cancelDiscard() -> Promise<void>
      - on 404 (not_found) during load: sets clear "program not found" bannerError, calls refreshSavedPrograms(), and preserves current canvas & isDirty state intact
    saveProgram() / saveAsNewProgram() -> Promise<boolean>
    toggleDrawer() / openDrawer() / closeDrawer() / refreshSavedPrograms() -> Promise<void>
    zoomIn() / zoomOut() / resetView() / setPan(pos) -> void
    openShortcuts() / closeShortcuts() / retryBannerAction() -> Promise<void> / dismissBannerError() -> void
```

### Canvas Adapter & Palette Drag-and-Drop (`frontend/src/canvas/drawflowAdapter.ts`)
```text
BLOCK_DND_MIME = "application/x-drawflow-block-kind" (fallback "text/plain")
  - BlockPalette sets DataTransfer payload to NodeKind; DrawflowCanvas converts drop (clientX, clientY) via container bounding rect + current pan/zoom into workspace.addBlock(kind, pos)

createDrawflowAdapter(container: HTMLElement, callbacks: DrawflowCallbacks) -> DrawflowAdapter
  syncFromGraph(graph: Graph, selectedNodeId: string | null) -> void
  setZoom(zoom: number) -> void
  setPan(pan: Position) -> void
  destroy() -> void
  - DrawflowCallbacks:
      onNodeMoved(nodeId: string, pos: Position) -> void
      onConnectionRequested(sourceId: string, sourcePort: string, targetId: string, targetPort: string) -> boolean
      onConnectionRemoved(sourceId: string, sourcePort: string, targetId: string, targetPort: string) -> void
      onNodeSelected(nodeId: string | null) -> void
      onPanChanged(pan: Position) -> void
  - when onConnectionRequested returns false, adapter immediately rolls back via editor.removeSingleConnection(...) so DrawFlow DOM never diverges from workspace.graph
```

## 4. Data model & flow

**Entities**
- **`Graph` / `GraphNode` / `GraphEdge`** — Canonical visual program structure (1-to-1 with `backend/internal/program/model.go`).
- **`DrawflowExportData`** — Ephemeral visual canvas representation synchronized from/to `Graph` via `drawflowCodec`.
- **`Program` / `ProgramSummary`** — Persisted backend records managed via `ProgramApiClient`.
- **`WorkspaceState`** — Active editing session (`programId`, `programName`, `graph`, `isDirty`, `selectedNodeId`, viewport, drawer, dialogs, errors, live announcements).

**Primary flow (`Build x = 2 + 3; print(x)` → Save → Reload → Load)**
1. Learner lands on `App.vue` → `useEditorWorkspace` initializes `createStarterGraph()` (`Start` block at `(80, 120)`), `isDirty = false`, `isDrawerOpen = false`.
2. Learner adds `Number(2)`, `Number(3)`, `Math(+)`, `Assign(x)`, `Variable(x)`, `Output` (via palette click/drag or keyboard `Enter`), edits inline fields, and wires ports (via mouse drag in `DrawflowCanvas` or keyboard `C` → `KeyboardWiringDialog`). Every mutation passes `guardrails`, updates `workspace.graph`, marks `isDirty = true`, syncs `DrawflowAdapter`, and updates `liveAnnouncement`.
3. Learner enters `"Sum Demo"` and triggers `Save` (`Ctrl/Cmd+S` or button) → `validateProgramName` succeeds → `HttpProgramClient.createProgram("Sum Demo", graph)` sends `POST /api/v1/programs` → receives `201 Program` → binds `programId`, sets `isDirty = false`, refreshes `savedPrograms` (placing `"Sum Demo"` first), announces `"Saved program Sum Demo"`.
4. After full page reload, learner opens Saved Programs drawer (`Saved Programs` button) → `GET /api/v1/programs` → selects `"Sum Demo"` → `GET /api/v1/programs/{id}` → `workspace` loads exact `graph` + `programName`, `drawflowCodec.graphToDrawflow` restores every block position, inline value, and semantic wire verbatim, and `isDirty` resets to `false`.

- **Consistency boundaries:** In-memory canvas state updates atomically per user action; persistence updates (`Save`, `Save As New`) commit only on backend `2xx` confirmation (on error, `graph` and `isDirty` remain intact).
- **Migration impact:** None — zero backend or Dgraph schema changes in Sub-spec 2.

## 5. Testing strategy

| Acceptance criterion | Level | Asserts | Fakes / mocks |
| --- | --- | --- | --- |
| `AC-1` (Initial landing state) | Component integration (Vitest + Testing Library) | Pre-seeded `Start` block, `1 / 100` counter, 9-block palette, toolbar controls, collapsed drawer, clean unsaved state | In-memory fake `ProgramApiClient` |
| `AC-2` (All 9 block types & inline edit) | Unit + Component | Adding all 9 kinds, expected ports, inline edits (numbers, vars, `+ - * /`, `== != < <= > >=`, loop var, literal fallbacks), dirty flag | Real `domain/`, fake API client |
| `AC-3` (Port wiring, fan-out & override) | Unit + Component | Mouse & keyboard flow/value wiring, wired-override indicator, expression output fan-out, disconnect restoring inline fallback | Real `domain/` & `guardrails`, fake API client |
| `AC-4` (100% mouse-free keyboard authoring) | Component integration (`userEvent` keyboard only) | Add block, cycle focus, arrow/Shift+arrow nudge, inline edit, `C` wiring dialog connect/disconnect, delete with focus move, save & load — zero pointer clicks, live announcements | Fake API client |
| `AC-5` (Live guardrails & single `Start`) | Unit + Component | Flow↔value rejection, self-loop rejection, flow & expr cycle rejection, occupied single-slot rejection (preserves existing wire), second `Start` rejection, accessible announcements | Real `guardrails` |
| `AC-6` (100-block limit) | Unit + Component | 100th block succeeds (`100 / 100`), 101st blocked with announcement | Real `guardrails` |
| `AC-7` (`Save`, update, `Save As New`) | Unit + Component | First `Save` → `createProgram`, edit + `Save` → `updateProgram` (same ID), `Save As New` → `createProgram` (new ID, original untouched), drawer list order | Fake `ProgramApiClient` |
| `AC-8` (Draft save & lossless round-trip) | Unit + Live Backend E2E | Codec round-trip of complete & incomplete drafts, reload + load verbatim, plus live Go backend `POST` → `GET` → `POST /run` proving `x = 2 + 3; print(x)` outputs `5` | Unit: none; E2E: real Go backend server |
| `AC-9` (Unsaved discard guard & tab leave) | Unit + Component | Confirmation dialog on `New`/`Load` when dirty, Cancel/`Escape` restores focus, Confirm discards, clean bypasses prompt, `beforeunload` prevented iff dirty | Fake API client |
| `AC-10` (Invalid name & non-destructive errors) | Unit + Component | Blank / >120-char name focuses input + inline error; `404`/network/`500` errors show safe banner + retry and keep canvas edits intact | Failing fake `ProgramApiClient` |
| `AC-11` (Viewport, shortcuts help & WCAG AA) | Unit + Component + `axe-core` | Zoom/reset/pan controls, `?`/`Escape` shortcuts dialog, zero `axe-core` violations, mathematical WCAG 2.2 AA contrast verification (`>= 4.5:1` text, `>= 3:1` UI) | Real CSS token palette |
| `AC-12` (Bidirectional conversion & coverage) | Unit + Coverage report | All 9 kinds, nested `if_else`/`for`/`code_block`, missing positions auto-layout, incomplete drafts, `>= 80%` line coverage on `src/domain/` | Zero mocks (pure functions) |

- **Real dependencies required:** Real `domain/` functions in all UI tests (never mock guardrails or codec); real `jerosoler/Drawflow` package mounted in `DrawflowCanvas` tests and Vite production build; real Sub-spec 1 Go server (`go run ./cmd/server` with in-memory store or HTTP test harness) for live save → load → run round-trip verification at Stage 5.

## 6. Sequencing & dependencies

1. **T001** — Scaffold `frontend/` workspace, DrawFlow/Vue/TS/Vite/ESLint/Prettier/Vitest toolchain, `frontend/scripts/verify.sh`, and recalibrate `02-DOCS/wiki/sdd/config.yaml` — depends on: none — [serial]
2. **T002** — Pure domain model (`programModel.ts`) + live authoring guardrails (`guardrails.ts`) — depends on: T001 — [serial]
3. **T003** — Bidirectional DrawFlow codec & fallback layout (`drawflowCodec.ts`) — depends on: T002 — [parallelizable with T004]
4. **T004** — Typed REST `ProgramApiClient` & safe error normalization (`programClient.ts`) — depends on: T002 — [parallelizable with T003]
5. **T005** — Reactive workspace state engine (`useEditorWorkspace.ts`) — depends on: T003, T004 — [serial]
6. **T006** — WCAG 2.2 AA tokens + contrast test, Toolbar, Palette, Drawer, Dialogs, Status bar — depends on: T005 — [serial]
7. **T007** — DrawFlow adapter (`drawflowAdapter.ts`), `BlockNodeCard.vue`, and `DrawflowCanvas.vue` — depends on: T005, T006 — [serial]
8. **T008** — `App.vue` composition, global input-safe shortcuts, `beforeunload` guard, keyboard-only & `axe-core` integration suite — depends on: T006, T007 — [serial]
9. **T009** — Closing verification: `frontend/scripts/verify.sh`, `backend/scripts/verify.sh`, coverage gate, and live Sub-spec 1 backend round-trip check — depends on: T001–T008 — [serial]

- **Parallel candidates:** `T003` (`src/domain/drawflowCodec.ts`) and `T004` (`src/api/programClient.ts`) share zero files.
- **Hard ordering constraints:** `T002` pins canonical types consumed by `T003`, `T004`, and `T005`; `T005` pins reactive workspace actions consumed by all UI components in `T006`–`T008`.

## 7. Risks & open decisions

**Risks**

| Risk | Trigger | Impact | Mitigation / spike to retire it |
| --- | --- | --- | --- |
| DrawFlow DOM/SVG event quirks in jsdom or Vue 3 mounting | `jerosoler/Drawflow` reads `getBoundingClientRect` / `offsetLeft` during drag/wire rendering | Flaky tests or desynced node positions/wires | Isolate DrawFlow behind `DrawflowAdapter` (`src/canvas/drawflowAdapter.ts`) with safe numeric guards; keep `workspace.graph` as single source of truth; verify both jsdom unit/component tests and real `vite build` |
| Inline `<input>` / `<select>` inside DrawFlow nodes hijacked by DrawFlow drag or canvas shortcuts | Pointer/key events bubbling to DrawFlow canvas or `window` | Learners cannot type variable names or numbers smoothly | Stop `mousedown`/`pointerdown` propagation on interactive form controls inside `BlockNodeCard.vue`; gate global canvas shortcuts behind `isEditableTarget(event.target)` |
| Single-slot wire rejection leaving DrawFlow's visual SVG wire behind | DrawFlow draws its SVG curve before emitting `connectionCreated` | Visual phantom wire not present in canonical `Graph` | On `connectionCreated`, run `validateConnection`; on failure immediately call `editor.removeSingleConnection(...)` and emit accessible announcement |
| Vite / backend URL mismatch during local dev | Frontend served on `:5173`, Go backend on `:8081` | Failed `Save`/`List`/`Load` due to CORS or wrong host | Configure Vite `/api` proxy → `VITE_API_TARGET` (`http://localhost:8081`) in `vite.config.ts` and relative default base URL `""` in `HttpProgramClient` |
| Exceeding `REVIEW.md` 400-line / 12-file PR review budget | Full greenfield frontend scaffold + UI components | Requires human PR review (no self-merge) | Keep modules small, cohesive, and well-tested per task; open PR for human review at `ship` without self-merging |

**Open decisions**
- None — all Sub-spec 2 product and architectural decisions are settled and recorded in [D-0007](../decisions.md) and [D-0008](../decisions.md).

---

## Tasks
<!-- generated by tasks on 2026-12-17; IDs are stable, do not renumber -->

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 | | Scaffold `frontend/` workspace (Vue 3, strict TS, Vite + `/api` proxy, DrawFlow, ESLint/Prettier, Vitest + coverage + axe, `frontend/scripts/verify.sh`) and recalibrate `02-DOCS/wiki/sdd/config.yaml` | `cd frontend && ./scripts/verify.sh` exits 0 with smoke test passing; `pnpm-lock.yaml` committed; `config.yaml` lists both backend and frontend verify commands | — | AC-1, AC-11, AC-12 | 1 |
| T002 | | Implement canonical `programModel` (9 block specs, ports, starter graph) and `guardrails` (100-block cap, single interactive `Start`, port family/multiplicity/cycle checks, name validation) with TDD unit tests | `cd frontend && pnpm test -- src/domain/programModel.test.ts src/domain/guardrails.test.ts` green; all 9 block specs, fan-out, cycle, self-loop, single-`Start`, 100-node, and name boundary tests pass | T001 | AC-2, AC-3, AC-5, AC-6, AC-10, AC-12 | 1 |
| T003 | [P] | Implement lossless bidirectional `drawflowCodec` (semantic ports ↔ DrawFlow slots, canonical string IDs ↔ numeric IDs, non-overlapping default layout for missing coordinates) with TDD unit tests | `cd frontend && pnpm test -- src/domain/drawflowCodec.test.ts` green AND `cd frontend && pnpm test:coverage` shows `>= 80%` line coverage across `src/domain/` | T002 | AC-3, AC-8, AC-12 | 1 |
| T004 | [P] | Implement `HttpProgramClient` (`listPrograms`, `getProgram`, `createProgram`, `updateProgram`) and safe `ClientError` mapping with TDD unit tests | `cd frontend && pnpm test -- src/api/programClient.test.ts` green; covers `200`/`201`/`400`/`404`/`422`/`500`/network error without exposing stack traces or paths | T002 | AC-7, AC-8, AC-10 | 1 |
| T005 | | Implement `useEditorWorkspace` state & actions (starter graph, block CRUD, nudge/focus, keyboard wiring session, dirty guard, `New`/`Save`/`Save As New`/`List`/`Load`, collapsed drawer default, zoom/pan, retryable error banners, `404` auto-refresh, `beforeunload` helper) with TDD unit tests | `cd frontend && pnpm test -- src/state/useEditorWorkspace.test.ts` green; covers AC-1..AC-11 state transitions including in-flight locking, `retryBannerAction()`, `404` Saved Programs refresh, and non-destructive errors | T003, T004 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11 | 1 |
| T006 | | Implement WCAG 2.2 AA design tokens (`tokens.css` + contrast test), `EditorToolbar`, `BlockPalette` (`Flow` and `Statements & Values` groups + DnD MIME), `SavedProgramsDrawer`, `DiscardConfirmDialog`, `ShortcutsHelpDialog`, `KeyboardWiringDialog` (connect + incoming/outgoing disconnect), and `StatusAnnouncementBar` (with retry) with TDD component tests | `cd frontend && pnpm test -- src/styles/contrast.test.ts src/components/WorkspaceChrome.test.ts` green; all WCAG 2.2 AA contrast pairs pass (`>= 4.5:1` / `>= 3:1`), dialog focus/Escape/restore works, error banner Retry invokes `retryBannerAction()` | T005 | AC-1, AC-4, AC-6, AC-7, AC-9, AC-10, AC-11 | 1 |
| T007 | | Implement `DrawflowAdapter` (`jerosoler/Drawflow` integration with live connection rollback), `BlockNodeCard`, and `DrawflowCanvas` (including palette drag-and-drop placement) with TDD component tests | `cd frontend && pnpm test -- src/components/DrawflowCanvas.test.ts` green; all 9 blocks render inline fields & ports, palette DnD places block at drop coordinates, wired-override state toggles, mouse/keyboard wiring & nudging & live guardrails pass | T005, T006 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-8, AC-11 | 1 |
| T008 | | Compose `App.vue` with global input-safe shortcuts, `beforeunload` dirty guard, complete 100% keyboard-only authoring flow test, and `axe-core` accessibility audit test | `cd frontend && pnpm test -- src/App.test.ts` green; full keyboard-only build→save→load journey passes with zero pointer events and zero `axe-core` violations | T006, T007 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11 | 1 |
| T009 | | Closing gate: run `frontend/scripts/verify.sh`, `backend/scripts/verify.sh`, `>= 80%` coverage check, and live Go backend save → reload → run round-trip verification | Both verify scripts exit 0; `src/domain/` coverage `>= 80%`; live backend round-trip of `"Sum Demo"` (`x = 2 + 3; print(x)`) loads verbatim and executes with output `"5"` | T001–T008 | AC-1..AC-12 | — |

### Per-task Interfaces

- **T001**
  - *Consumes:* `constitution.md` principles 1, 4–7; `02-DOCS/wiki/sdd/config.yaml`.
  - *Produces:* `frontend/package.json`, `frontend/pnpm-lock.yaml`, `frontend/tsconfig.json`, `frontend/vite.config.ts` (`/api` proxy to `VITE_API_TARGET ?? "http://localhost:8081"`), `frontend/vitest.config.ts`, `frontend/eslint.config.js`, `frontend/.prettierrc.json`, `frontend/index.html`, `frontend/src/main.ts`, `frontend/scripts/verify.sh` (format check, lint, `vue-tsc --noEmit`, `vitest run --coverage`, `vite build`), updated `02-DOCS/wiki/sdd/config.yaml`.
- **T002**
  - *Consumes:* Sub-spec 1 contract from §0 Global Constraints.
  - *Produces:* `frontend/src/domain/programModel.ts` (`NodeKind`, `NodeData`, `Position`, `GraphNode`, `GraphEdge`, `Graph`, `Program`, `ProgramSummary`, `ValidationIssue`, `PortSpec`, `BlockSpec`, `BLOCK_CATALOG`, `BLOCK_DND_MIME`, `MAX_NODES = 100`, `MAX_NAME_LENGTH = 120`, `createDefaultNode`, `createStarterGraph`, `createEdgeId`), `frontend/src/domain/guardrails.ts` (`canAddBlock`, `validateConnection`, `listCompatibleTargets`, `isValuePortWired`, `validateProgramName`, `nextNonOverlappingPosition`).
- **T003**
  - *Consumes:* `frontend/src/domain/programModel.ts` (`Graph`, `NodeKind`, `BLOCK_CATALOG`).
  - *Produces:* `frontend/src/domain/drawflowCodec.ts` (`DrawflowExportData`, `portToDrawflowSlot`, `drawflowSlotToPort`, `graphToDrawflow`, `drawflowToGraph`).
- **T004**
  - *Consumes:* `frontend/src/domain/programModel.ts` (`Graph`, `Program`, `ProgramSummary`, `ValidationIssue`); REST contract from §0.
  - *Produces:* `frontend/src/api/programClient.ts` (`ProgramApiClient`, `ClientError`, `HttpProgramClient`, `createHttpProgramClient(baseUrl?, fetchImpl?)`).
- **T005**
  - *Consumes:* `programModel.ts`, `guardrails.ts`, `drawflowCodec.ts`, `programClient.ts`.
  - *Produces:* `frontend/src/state/useEditorWorkspace.ts` (`useEditorWorkspace(client)`, `EditorWorkspace`, `WiringSession`, `PendingDiscard`, `BannerError`).
- **T006**
  - *Consumes:* `EditorWorkspace` interface (`T005`), `BLOCK_CATALOG` + `BLOCK_DND_MIME` (`T002`), `listCompatibleTargets` (`T002`).
  - *Produces:* `frontend/src/styles/tokens.css`, `frontend/src/styles/base.css`, `frontend/src/components/EditorToolbar.vue`, `frontend/src/components/BlockPalette.vue` (2 headings: `Flow` and `Statements & Values`; sets `BLOCK_DND_MIME` on dragstart), `frontend/src/components/SavedProgramsDrawer.vue`, `frontend/src/components/DiscardConfirmDialog.vue`, `frontend/src/components/ShortcutsHelpDialog.vue`, `frontend/src/components/KeyboardWiringDialog.vue` (outgoing connect + incoming/outgoing disconnect), `frontend/src/components/StatusAnnouncementBar.vue` (wired to `retryBannerAction()`).
- **T007**
  - *Consumes:* `EditorWorkspace` (`T005`), `drawflowCodec.ts` (`T003`), `guardrails.ts` (`T002`), `BLOCK_DND_MIME` (`T002`), `tokens.css` (`T006`).
  - *Produces:* `frontend/src/canvas/drawflowAdapter.ts` (`createDrawflowAdapter`), `frontend/src/components/BlockNodeCard.vue`, `frontend/src/components/DrawflowCanvas.vue`.
- **T008**
  - *Consumes:* `useEditorWorkspace` (`T005`), `createHttpProgramClient` (`T004`), all components (`T006`, `T007`).
  - *Produces:* `frontend/src/App.vue`, `frontend/src/main.ts` (wired to real `App.vue`), `frontend/src/App.test.ts` (full keyboard-only journey + `axe-core` audit + `beforeunload`).
- **T009**
  - *Consumes:* All prior tasks (`T001`–`T008`) and live `backend/` server.
  - *Produces:* Verified green runs of `frontend/scripts/verify.sh` + `backend/scripts/verify.sh` + live backend round-trip transcript for `02-DOCS/wiki/sdd/verifications/visual-node-editor-<date>.md`.

### Review Workload & Delivery Forecast

- **Tasks:** 9 (`T001`–`T009`), 8 code tasks (all Tier 1 → 1 fresh-context reviewer per task via `review ledger round` + `review-package`).
- **Expected diff vs review budget (`config.yaml`: 400 lines / 12 files):** Greenfield `frontend/` scaffold + Vue 3 components will exceed the 400-line / 12-file single-PR review budget.
- **Delivery strategy:** Open PR against `main` after closing `verify` and closing `review`, and leave open for human review (no self-merge, matching `config.yaml` `ask-on-risk` and `D-0006`).
