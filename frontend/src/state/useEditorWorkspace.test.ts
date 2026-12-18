import { describe, expect, it, vi } from "vitest";
import { ClientError, type ProgramApiClient } from "../api/programClient";
import { type Graph, MAX_NODES, type Program, type ProgramSummary } from "../domain/programModel";
import { useEditorWorkspace } from "./useEditorWorkspace";

function createInMemoryClient(initial: Program[] = []): {
  client: ProgramApiClient;
  store: Map<string, Program>;
  spies: {
    listPrograms: ReturnType<typeof vi.fn>;
    getProgram: ReturnType<typeof vi.fn>;
    createProgram: ReturnType<typeof vi.fn>;
    updateProgram: ReturnType<typeof vi.fn>;
    runDraft: ReturnType<typeof vi.fn>;
  };
} {
  const store = new Map<string, Program>();
  let idSeq = 1;
  let clockSeq = 1;
  for (const p of initial) {
    store.set(p.id, structuredClone(p));
  }

  const listPrograms = vi.fn(async (): Promise<ProgramSummary[]> => {
    return [...store.values()]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(({ id, name, created_at, updated_at }) => ({ id, name, created_at, updated_at }));
  });

  const getProgram = vi.fn(async (id: string): Promise<Program> => {
    const found = store.get(id);
    if (!found) {
      throw new ClientError({
        kind: "not_found",
        code: "not_found",
        message: "That saved program could not be found.",
        status: 404,
      });
    }
    return structuredClone(found);
  });

  const createProgram = vi.fn(async (name: string, graph: Graph): Promise<Program> => {
    const now = new Date(Date.UTC(2026, 11, 17, 12, clockSeq++, 0)).toISOString();
    const prog: Program = {
      id: `prog-${idSeq++}`,
      name,
      graph: structuredClone(graph),
      created_at: now,
      updated_at: now,
    };
    store.set(prog.id, structuredClone(prog));
    return structuredClone(prog);
  });

  const updateProgram = vi.fn(async (id: string, name: string, graph: Graph): Promise<Program> => {
    const existing = store.get(id);
    if (!existing) {
      throw new ClientError({
        kind: "not_found",
        code: "not_found",
        message: "That saved program could not be found.",
        status: 404,
      });
    }
    const updated: Program = {
      ...existing,
      name,
      graph: structuredClone(graph),
      updated_at: new Date(Date.UTC(2026, 11, 17, 12, clockSeq++, 0)).toISOString(),
    };
    store.set(id, structuredClone(updated));
    return structuredClone(updated);
  });

  const runDraft = vi.fn(async () => ({
    status: "succeeded" as const,
    python_code: "",
    output: "",
    output_truncated: false,
    variables: {},
  }));

  return {
    client: { listPrograms, getProgram, createProgram, updateProgram, runDraft },
    store,
    spies: { listPrograms, getProgram, createProgram, updateProgram, runDraft },
  };
}

describe("useEditorWorkspace", () => {
  it("initializes with starter Start block, clean state, collapsed drawer, and 1/100 count (AC-1)", () => {
    const { client } = createInMemoryClient();
    const ws = useEditorWorkspace(client);

    expect(ws.graph.value.nodes).toHaveLength(1);
    expect(ws.graph.value.nodes[0]?.kind).toBe("start");
    expect(ws.blockCount.value).toBe(1);
    expect(ws.hasStartBlock.value).toBe(true);
    expect(ws.isDirty.value).toBe(false);
    expect(ws.isDrawerOpen.value).toBe(false);
    expect(ws.shouldWarnBeforeUnload()).toBe(false);
  });

  it("adds blocks, enforces single Start and 100-block cap, edits fields, nudges, cycles focus, wires & disconnects (AC-2..AC-6)", () => {
    const { client } = createInMemoryClient();
    const ws = useEditorWorkspace(client);

    // Reject duplicate Start interactively
    expect(ws.addBlock("start")).toBeNull();
    expect(ws.announcementPriority.value).toBe("assertive");
    expect(ws.liveAnnouncement.value).toMatch(/one start/i);

    const num = ws.addBlock("number", { x: 100, y: 240 });
    const assign = ws.addBlock("assign", { x: 360, y: 120 });
    expect(num).not.toBeNull();
    expect(assign).not.toBeNull();
    expect(ws.isDirty.value).toBe(true);
    expect(ws.shouldWarnBeforeUnload()).toBe(true);

    // Inline edit + clear optional numeric field to undefined
    ws.updateNodeData(num!.id, { value: 42 });
    expect(ws.graph.value.nodes.find((n) => n.id === num!.id)?.data.value).toBe(42);
    ws.updateNodeData(num!.id, { value: undefined });
    expect("value" in ws.graph.value.nodes.find((n) => n.id === num!.id)!.data).toBe(false);

    // Nudge focused block (assign is selected after add)
    ws.nudgeSelectedNode(16, -16);
    expect(ws.graph.value.nodes.find((n) => n.id === assign!.id)?.position).toEqual({
      x: 376,
      y: 104,
    });

    // Cycle focus wraps across blocks
    ws.cycleFocusNode(1);
    expect(ws.selectedNodeId.value).toBe("start-1");
    ws.cycleFocusNode(-1);
    expect(ws.selectedNodeId.value).toBe(assign!.id);

    // Valid wires succeed; invalid flow->value wire rejects with assertive announcement
    expect(ws.connectPorts("start-1", "next", assign!.id, "in")).toBe(true);
    expect(ws.connectPorts(num!.id, "value", assign!.id, "value")).toBe(true);
    expect(ws.connectPorts(num!.id, "value", assign!.id, "in")).toBe(false);
    expect(ws.announcementPriority.value).toBe("assertive");

    // Disconnect restores edge list
    const edgeId = ws.graph.value.edges[1]!.id;
    ws.disconnectEdge(edgeId);
    expect(ws.graph.value.edges).toHaveLength(1);

    // Deleting a node removes incident edges and moves focus to a remaining node
    ws.deleteNode(assign!.id);
    expect(ws.graph.value.edges).toHaveLength(0);
    expect(ws.selectedNodeId.value).not.toBeNull();
    expect(ws.selectedNodeId.value).not.toBe(assign!.id);

    // Fill to 100 blocks then reject 101st
    while (ws.blockCount.value < MAX_NODES) {
      expect(ws.addBlock("number")).not.toBeNull();
    }
    expect(ws.blockCount.value).toBe(100);
    expect(ws.canAddMore.value).toBe(false);
    expect(ws.addBlock("number")).toBeNull();
    expect(ws.blockCount.value).toBe(100);
  });

  it("handles Save (create + update in place), Save As New, and Saved Programs list ordering (AC-7, AC-8)", async () => {
    const { client, store, spies } = createInMemoryClient();
    const ws = useEditorWorkspace(client);

    ws.addBlock("output", { x: 360, y: 120 });
    ws.setProgramName("  Sum Demo  ");

    // First Save creates new program
    expect(await ws.saveProgram()).toBe(true);
    expect(spies.createProgram).toHaveBeenCalledTimes(1);
    expect(ws.programId.value).toBe("prog-1");
    expect(ws.programName.value).toBe("Sum Demo");
    expect(ws.isDirty.value).toBe(false);
    expect(ws.savedPrograms.value[0]?.id).toBe("prog-1");

    // Edit + Save updates same ID in place
    ws.addBlock("number", { x: 100, y: 300 });
    expect(ws.isDirty.value).toBe(true);
    expect(await ws.saveProgram()).toBe(true);
    expect(spies.updateProgram).toHaveBeenCalledTimes(1);
    expect(ws.programId.value).toBe("prog-1");
    expect(ws.isDirty.value).toBe(false);

    // Save As New creates distinct copy without overwriting prog-1
    ws.setProgramName("Sum Demo Copy");
    expect(await ws.saveAsNewProgram()).toBe(true);
    expect(spies.createProgram).toHaveBeenCalledTimes(2);
    expect(ws.programId.value).toBe("prog-2");
    expect(store.get("prog-1")?.name).toBe("Sum Demo");
    expect(store.get("prog-2")?.name).toBe("Sum Demo Copy");
    expect(ws.savedPrograms.value[0]?.id).toBe("prog-2");
  });

  it("guards New and Load with discard confirmation when dirty, and bypasses when clean (AC-9)", async () => {
    const existing: Program = {
      id: "saved-1",
      name: "Saved Program",
      graph: {
        nodes: [
          { id: "s1", kind: "start", data: {}, position: { x: 80, y: 120 } },
          { id: "o1", kind: "output", data: { value: 9 }, position: { x: 320, y: 120 } },
        ],
        edges: [{ id: "e1", source: "s1", source_port: "next", target: "o1", target_port: "in" }],
      },
      created_at: "2026-12-17T10:00:00Z",
      updated_at: "2026-12-17T10:00:00Z",
    };
    const { client } = createInMemoryClient([existing]);
    const ws = useEditorWorkspace(client);

    // Clean load proceeds immediately without prompting
    await ws.requestLoadProgram("saved-1");
    expect(ws.pendingDiscard.value).toBeNull();
    expect(ws.programId.value).toBe("saved-1");
    expect(ws.graph.value.nodes).toHaveLength(2);
    expect(ws.isDirty.value).toBe(false);

    // Dirty edit triggers confirmation dialog on New; cancel keeps edits
    ws.addBlock("number");
    expect(ws.isDirty.value).toBe(true);
    await ws.requestNewProgram();
    expect(ws.pendingDiscard.value).toEqual({ kind: "new" });
    ws.cancelDiscard();
    expect(ws.pendingDiscard.value).toBeNull();
    expect(ws.graph.value.nodes).toHaveLength(3);

    // Confirming New resets to starter Start block
    await ws.requestNewProgram();
    await ws.confirmDiscard();
    expect(ws.programId.value).toBeNull();
    expect(ws.programName.value).toBe("");
    expect(ws.graph.value.nodes).toHaveLength(1);
    expect(ws.isDirty.value).toBe(false);

    // Dirty edit triggers confirmation dialog on Load; confirm replaces canvas
    ws.setProgramName("Unsaved Draft");
    expect(ws.isDirty.value).toBe(true);
    await ws.requestLoadProgram("saved-1");
    expect(ws.pendingDiscard.value).toMatchObject({ kind: "load", programId: "saved-1" });
    await ws.confirmDiscard();
    expect(ws.programId.value).toBe("saved-1");
    expect(ws.programName.value).toBe("Saved Program");
    expect(ws.isDirty.value).toBe(false);
  });

  it("handles blank name, retryable network errors, 404 auto-refresh, in-flight locking, and viewport controls (AC-10, AC-11)", async () => {
    const { client, spies } = createInMemoryClient();
    const ws = useEditorWorkspace(client);

    // Blank name sets nameError and blocks save
    expect(await ws.saveProgram()).toBe(false);
    expect(ws.nameError.value).toMatch(/program name/i);
    expect(spies.createProgram).not.toHaveBeenCalled();

    // Network failure on Save sets retryable bannerError and preserves edits; Retry succeeds
    ws.addBlock("number");
    ws.setProgramName("Retryable");
    spies.createProgram.mockRejectedValueOnce(
      new ClientError({
        kind: "network",
        code: "network_error",
        message: "Unable to reach the program service.",
      }),
    );

    expect(await ws.saveProgram()).toBe(false);
    expect(ws.bannerError.value).toEqual({
      message: "Unable to reach the program service.",
      canRetry: true,
    });
    expect(ws.isDirty.value).toBe(true);
    expect(ws.graph.value.nodes).toHaveLength(2);

    await ws.retryBannerAction();
    expect(ws.bannerError.value).toBeNull();
    expect(ws.isDirty.value).toBe(false);
    expect(ws.programId.value).toBe("prog-1");

    // 404 on Load shows not-found banner, refreshes Saved Programs list, and keeps current canvas intact
    const listCallsBefore = spies.listPrograms.mock.calls.length;
    await ws.requestLoadProgram("missing-id");
    expect(ws.bannerError.value).toMatchObject({ canRetry: false });
    expect(spies.listPrograms.mock.calls.length).toBeGreaterThan(listCallsBefore);
    expect(ws.programId.value).toBe("prog-1");
    expect(ws.graph.value.nodes).toHaveLength(2);

    // Viewport zoom/reset/pan and shortcuts toggle
    ws.zoomIn();
    expect(ws.zoom.value).toBeGreaterThan(1);
    ws.setPan({ x: 120, y: -40 });
    expect(ws.pan.value).toEqual({ x: 120, y: -40 });
    ws.resetView();
    expect(ws.zoom.value).toBe(1);
    expect(ws.pan.value).toEqual({ x: 0, y: 0 });
    ws.zoomOut();
    expect(ws.zoom.value).toBeLessThan(1);

    ws.openShortcuts();
    expect(ws.isShortcutsOpen.value).toBe(true);
    ws.closeShortcuts();
    expect(ws.isShortcutsOpen.value).toBe(false);
  });

  it("ignores duplicate concurrent saves while in-flight and refreshes list when opening Saved Programs drawer", async () => {
    const { client, spies } = createInMemoryClient();
    let resolveSave!: (p: Program) => void;
    spies.createProgram.mockImplementationOnce(
      () =>
        new Promise<Program>((resolve) => {
          resolveSave = resolve;
        }),
    );

    const ws = useEditorWorkspace(client);
    ws.setProgramName("Concurrent Test");

    const first = ws.saveProgram();
    expect(ws.isBusy.value).toBe(true);
    // Second trigger while in-flight is ignored
    const second = await ws.saveProgram();
    expect(second).toBe(false);
    expect(spies.createProgram).toHaveBeenCalledTimes(1);

    resolveSave({
      id: "prog-99",
      name: "Concurrent Test",
      graph: ws.graph.value,
      created_at: "2026-12-17T12:00:00Z",
      updated_at: "2026-12-17T12:00:00Z",
    });
    expect(await first).toBe(true);
    expect(ws.isBusy.value).toBe(false);

    // Drawer toggles open and refreshes saved list
    const listBefore = spies.listPrograms.mock.calls.length;
    await ws.toggleDrawer();
    expect(ws.isDrawerOpen.value).toBe(true);
    expect(spies.listPrograms.mock.calls.length).toBe(listBefore + 1);
    await ws.toggleDrawer();
    expect(ws.isDrawerOpen.value).toBe(false);

    // Wiring session opens for valid node and closes cleanly
    ws.openWiringSession("start-1");
    expect(ws.wiringSession.value).toEqual({ nodeId: "start-1" });
    ws.closeWiringSession();
    expect(ws.wiringSession.value).toBeNull();
  });

  it("clears list banner on retry success, guards load retry after new edits, preserves in-flight edits, and hydrates missing positions", async () => {
    const positionless: Program = {
      id: "ext-1",
      name: "External Draft",
      graph: {
        nodes: [
          { id: "s1", kind: "start", data: {} },
          { id: "n1", kind: "number", data: { value: 5 } },
        ],
        edges: [],
      },
      created_at: "2026-12-17T10:00:00Z",
      updated_at: "2026-12-17T10:00:00Z",
    };
    const { client, spies } = createInMemoryClient([positionless]);
    const ws = useEditorWorkspace(client);

    // 1. Failed refreshSavedPrograms -> retry clears bannerError
    spies.listPrograms.mockRejectedValueOnce(
      new ClientError({ kind: "network", code: "network_error", message: "Offline" }),
    );
    await ws.refreshSavedPrograms();
    expect(ws.bannerError.value).toEqual({ message: "Offline", canRetry: true });
    await ws.retryBannerAction();
    expect(ws.bannerError.value).toBeNull();
    expect(ws.savedPrograms.value).toHaveLength(1);

    // 2. No-op updateNodeData & zero/NaN nudge do not mark workspace dirty
    ws.updateNodeData("start-1", {});
    ws.nudgeSelectedNode(0, 0);
    ws.nudgeSelectedNode(Number.NaN, 16);
    expect(ws.isDirty.value).toBe(false);

    // 3. Failed load -> new canvas edit -> retry routes through discard confirmation
    spies.getProgram.mockRejectedValueOnce(
      new ClientError({ kind: "network", code: "network_error", message: "Load failed" }),
    );
    await ws.requestLoadProgram("ext-1");
    expect(ws.bannerError.value).toEqual({ message: "Load failed", canRetry: true });
    ws.addBlock("output");
    expect(ws.isDirty.value).toBe(true);
    await ws.retryBannerAction();
    expect(ws.pendingDiscard.value).toMatchObject({ kind: "load", programId: "ext-1" });

    // Confirming discard loads positionless program with hydrated non-overlapping positions & clean state
    await ws.confirmDiscard();
    expect(ws.isDirty.value).toBe(false);
    expect(ws.graph.value.nodes[0]?.position).toBeDefined();
    expect(ws.graph.value.nodes[1]?.position).toBeDefined();
    const origX = ws.graph.value.nodes[0]!.position!.x;
    ws.nudgeSelectedNode(16, 0);
    expect(ws.graph.value.nodes[0]!.position!.x).toBe(origX + 16);

    // 4. Edits made while Save is in flight stay dirty and keep newer program name
    let resolveUpdate!: (p: Program) => void;
    spies.updateProgram.mockImplementationOnce(
      () =>
        new Promise<Program>((resolve) => {
          resolveUpdate = resolve;
        }),
    );
    ws.setProgramName("Saved V1");
    const savePromise = ws.saveProgram();
    // Mutate graph and name while save is still in flight
    ws.addBlock("number");
    ws.setProgramName("Saved V2 Draft");
    resolveUpdate({
      ...positionless,
      name: "Saved V1",
      updated_at: "2026-12-17T14:00:00Z",
    });
    expect(await savePromise).toBe(true);
    expect(ws.isDirty.value).toBe(true);
    expect(ws.programName.value).toBe("Saved V2 Draft");
  });

  it("manages Code & Run panel, <1280px swap/restore, runProgram snapshot/Outdated/epoch guards, highlights, and Retry (T003, AC-1, AC-4, AC-5, AC-9, AC-10)", async () => {
    const { client, spies } = createInMemoryClient();
    const ws = useEditorWorkspace(client);

    // Default open on desktop
    expect(ws.isCodePanelOpen.value).toBe(true);
    expect(ws.isDrawerOpen.value).toBe(false);
    expect(ws.codePreview.value.status).toBe("empty");

    // Wide viewport (>= 1280px): both panels can stay open side by side
    ws.setCompactViewport(false);
    await ws.openDrawer();
    expect(ws.isDrawerOpen.value).toBe(true);
    expect(ws.isCodePanelOpen.value).toBe(true);
    ws.closeDrawer();

    // Compact viewport (< 1280px): Saved Programs swaps Code & Run and restores only if it was open
    ws.setCompactViewport(true);
    await ws.openDrawer();
    expect(ws.isDrawerOpen.value).toBe(true);
    expect(ws.isCodePanelOpen.value).toBe(false);
    ws.closeDrawer();
    expect(ws.isCodePanelOpen.value).toBe(true);

    ws.closeCodePanel();
    await ws.openDrawer();
    expect(ws.isDrawerOpen.value).toBe(true);
    expect(ws.isCodePanelOpen.value).toBe(false);
    ws.closeDrawer();
    expect(ws.isCodePanelOpen.value).toBe(false);

    // Triggering Run while Code & Run is closed auto-opens it without altering isDirty
    const startId = ws.graph.value.nodes[0]!.id;
    const assign = ws.addBlock("assign")!;
    ws.updateNodeData(assign.id, { name: "x", value: 5 });
    expect(ws.connectPorts(startId, "next", assign.id, "in")).toBe(true);
    expect(ws.isDirty.value).toBe(true);
    expect(ws.codePreview.value).toEqual({ status: "valid", code: "x = 5", issues: [] });

    let resolveRun!: (r: Awaited<ReturnType<ProgramApiClient["runDraft"]>>) => void;
    spies.runDraft.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRun = resolve;
        }),
    );

    const runPromise = ws.runProgram();
    expect(ws.isCodePanelOpen.value).toBe(true);
    expect(ws.isRunning.value).toBe(true);
    // Duplicate trigger ignored while running
    expect(await ws.runProgram()).toBeNull();
    expect(spies.runDraft).toHaveBeenCalledTimes(1);

    // Edit canvas while Run is in flight -> returned result immediately marked Outdated
    ws.updateNodeData(assign.id, { value: 9 });
    resolveRun({
      status: "succeeded",
      python_code: "x = 5",
      output: "",
      output_truncated: false,
      variables: { x: 5 },
    });
    const res = await runPromise;
    expect(res?.variables).toEqual({ x: 5 });
    expect(ws.isRunOutdated.value).toBe(true);
    expect(ws.isDirty.value).toBe(true);

    // Adding an invalid floating block and calling Run blocks execution & highlights it
    const floating = ws.addBlock("output")!;
    spies.runDraft.mockClear();
    expect(await ws.runProgram()).toBeNull();
    expect(spies.runDraft).not.toHaveBeenCalled();
    expect(ws.highlightedBlockIds.value).toContain(floating.id);
    expect(ws.selectedNodeId.value).toBe(floating.id);
    expect(ws.isRunOutdated.value).toBe(true);

    // Deleting the floating block auto-clears the highlight
    ws.deleteNode(floating.id);
    expect(ws.highlightedBlockIds.value).toEqual([]);

    // Network error on an already-outdated result preserves BOTH canvas edits and Outdated badge (F1)
    ws.updateNodeData(assign.id, { value: 12 });
    expect(ws.isRunOutdated.value).toBe(true);
    spies.runDraft.mockRejectedValueOnce(
      new ClientError({
        kind: "network",
        code: "network_error",
        message: "Unable to reach the program service.",
      }),
    );
    expect(await ws.runProgram()).toBeNull();
    expect(ws.isRunOutdated.value).toBe(true);
    expect(ws.bannerError.value?.canRetry).toBe(true);
    spies.runDraft.mockResolvedValueOnce({
      status: "succeeded",
      python_code: "x = 12",
      output: "",
      output_truncated: false,
      variables: { x: 12 },
    });
    await ws.retryBannerAction();
    expect(ws.bannerError.value).toBeNull();
    expect(ws.isRunOutdated.value).toBe(false);
    expect(ws.runResult.value?.variables).toEqual({ x: 12 });

    // Clear resets result, outdated badge, and highlights
    ws.clearRunResults();
    expect(ws.runResult.value).toBeNull();
    expect(ws.isRunOutdated.value).toBe(false);

    // In-flight Run cancelled cleanly when switching programs via New
    let resolveStale!: (r: Awaited<ReturnType<ProgramApiClient["runDraft"]>>) => void;
    spies.runDraft.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStale = resolve;
        }),
    );
    const stalePromise = ws.runProgram();
    await ws.requestNewProgram();
    await ws.confirmDiscard();
    resolveStale({
      status: "succeeded",
      python_code: "x = 9",
      output: "9",
      output_truncated: false,
      variables: { x: 9 },
    });
    expect(await stalePromise).toBeNull();
    expect(ws.runResult.value).toBeNull();
  });
});
