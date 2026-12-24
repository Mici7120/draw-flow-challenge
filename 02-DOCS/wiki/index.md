# Knowledge Base Index

> Canonical index of project wiki articles under `02-DOCS/wiki/`.

## Harness (`harness/`)

| Article | Path | Summary |
|---------|------|---------|
| User profile | `02-DOCS/wiki/harness/user-profile.md` | Communication register (`mixed`), project goals, context, and constraints |
| Harness decisions | `02-DOCS/wiki/harness/decisions.md` | Accepted onboarding plan and harness-level choices |
| Installation plan | `02-DOCS/wiki/harness/installation-plan.md` | Component-by-component breakdown of installed skills, agents, and guards |

## Spec-Driven Development (`sdd/`)

| Article | Path | Summary |
|---------|------|---------|
| Project constitution (SDD non-negotiables) | `02-DOCS/wiki/sdd/constitution.md` | Numbered, testable project principles and Definition of Done |
| SDD runtime config | `02-DOCS/wiki/sdd/config.yaml` | Calibrated SDD settings, testing commands, review budget, and skill registry path |
| SDD decisions log | `02-DOCS/wiki/sdd/decisions.md` | Append-only record of stack, security, and workflow decisions |

### Specs (`sdd/specs/`)

| Spec | Path | Summary |
|------|------|---------|
| Program model, persistence & sandboxed execution | `02-DOCS/wiki/sdd/specs/program-model-and-execution.md` | Sub-spec 1 of 3 — visual program contract, Python translation, persistence, and sandboxed execution |
| Visual node editor | `02-DOCS/wiki/sdd/specs/visual-node-editor.md` | Sub-spec 2 of 3 — interactive visual block editor, full mouse/keyboard operability, live wiring guardrails, and save/load workspace |
| Live code view & run UI | `02-DOCS/wiki/sdd/specs/live-code-view-and-run-ui.md` | Sub-spec 3 of 3 — live read-only Python 3.12 preview, block-linked validation feedback, draft run UI, output, variables, and error handling |
| String values & sandboxed HTTP request blocks | `02-DOCS/wiki/sdd/specs/strings-and-http-blocks.md` | Sub-spec 4 (draft) — string literals, concatenation, string output/comparisons, and host-mediated outbound HTTP GET/POST with SSRF protections |

### Plans (`sdd/plans/`)

| Plan | Path | Summary |
|------|------|---------|
| Program model, persistence & sandboxed execution | `02-DOCS/wiki/sdd/plans/program-model-and-execution.md` | Technical architecture, contracts, testing strategy, and task breakdown for Sub-spec 1 |
| Visual node editor | `02-DOCS/wiki/sdd/plans/visual-node-editor.md` | Technical architecture, DrawFlow adapter seam, contracts, WCAG 2.2 AA strategy, and task breakdown for Sub-spec 2 |
| Live code view & run UI | `02-DOCS/wiki/sdd/plans/live-code-view-and-run-ui.md` | Technical architecture, Python preview parity mirror, run-result contracts, WCAG 2.2 AA tokens, and task breakdown for Sub-spec 3 |
| String values & sandboxed HTTP request blocks | `02-DOCS/wiki/sdd/plans/strings-and-http-blocks.md` | Architecture, `httpguard` SSRF guard, host-mediated sandbox IPC (`fd 4`/`fd 5`), Go/TS contracts, and task breakdown for Sub-spec 4 |

### Analysis (`sdd/analysis/`)

| Report | Path | Summary |
|--------|------|---------|
| Program model, persistence & sandboxed execution | `02-DOCS/wiki/sdd/analysis/program-model-and-execution.md` | Pre-implementation consistency gate report (`GATE: PASS`) |
| Visual node editor | `02-DOCS/wiki/sdd/analysis/visual-node-editor.md` | Pre-implementation consistency gate report (`GATE: PASS` after reconciling F-1..F-7) |
| Live code view & run UI | `02-DOCS/wiki/sdd/analysis/live-code-view-and-run-ui.md` | Pre-implementation consistency gate report (`GATE: PASS`) |

### Progress (`sdd/progress/`)

| Ledger | Path | Summary |
|--------|------|---------|
| Program model, persistence & sandboxed execution | `02-DOCS/wiki/sdd/progress/program-model-and-execution.md` | Append-only per-task TDD/review ledger and decision queue for Sub-spec 1 |
| Visual node editor | `02-DOCS/wiki/sdd/progress/visual-node-editor.md` | Append-only per-task TDD/review ledger and decision queue for Sub-spec 2 |
| Live code view & run UI | `02-DOCS/wiki/sdd/progress/live-code-view-and-run-ui.md` | Append-only per-task TDD/review ledger and decision queue for Sub-spec 3 |

### Verifications (`sdd/verifications/`)

| Record | Path | Summary |
|--------|------|---------|
| Program model, persistence & sandboxed execution (2026-11-28) | `02-DOCS/wiki/sdd/verifications/program-model-and-execution-2026-11-28.md` | Closing verification record (`PASS`, all 6 core packages 83.4%–97.0%, AC-1..AC-13 proven) |
| Program model, persistence & sandboxed execution (2026-11-28 r2) | `02-DOCS/wiki/sdd/verifications/program-model-and-execution-2026-11-28-r2.md` | Post-closing-review fresh verification receipt (`PASS` at `335451c`) |
| Visual node editor (2026-12-17) | `02-DOCS/wiki/sdd/verifications/visual-node-editor-2026-12-17.md` | Closing verification record (`PASS`, 94.98% domain coverage, 0 axe violations, live Sub-spec 1 round-trip & run) |
| Visual node editor (2026-12-17 r2) | `02-DOCS/wiki/sdd/verifications/visual-node-editor-2026-12-17-r2.md` | Post-closing-review fresh verification receipt (`PASS` at `d9e0b9f`, 46/46 tests, F-1/F-2 proven) |
| Live code view & run UI (2026-12-18) | `02-DOCS/wiki/sdd/verifications/live-code-view-and-run-ui-2026-12-18.md` | Closing verification record (`PASS`, 93.70% domain coverage, 0 axe violations, live Go parity 5/5 verbatim) |
| Live code view & run UI (2026-12-18 r2) | `02-DOCS/wiki/sdd/verifications/live-code-view-and-run-ui-2026-12-18-r2.md` | Post-closing-review fresh verification receipt (`PASS` at `260d37c`, 63/63 tests, F1–F4 proven) |

### Reviews & Archive (`sdd/reviews/`, `sdd/archive/`)

| Artifact | Path | Summary |
|----------|------|---------|
| Closing review — Sub-spec 1 | `02-DOCS/wiki/sdd/reviews/program-model-and-execution.md` | Whole-branch closing review (`APPROVE` after F-01 fix) |
| Archive final report — Sub-spec 1 | `02-DOCS/wiki/sdd/archive/program-model-and-execution/final-report.md` | Ship summary, artifact links, and PR landing decision |
| Closing review — Sub-spec 2 | `02-DOCS/wiki/sdd/reviews/visual-node-editor.md` | Whole-branch closing review (`APPROVE` after F-1/F-2 DrawFlow runtime fixes) |
| Archive final report — Sub-spec 2 | `02-DOCS/wiki/sdd/archive/visual-node-editor/final-report.md` | Ship summary, artifact links, and PR landing decision (`D-0009`) |
| Closing review — Sub-spec 3 | `02-DOCS/wiki/sdd/reviews/live-code-view-and-run-ui.md` | Whole-branch closing review (`APPROVE` after F1–F4 fixes) |
| Archive final report — Sub-spec 3 | `02-DOCS/wiki/sdd/archive/live-code-view-and-run-ui/final-report.md` | Ship summary, artifact links, and PR landing decision (`D-0012`) |
