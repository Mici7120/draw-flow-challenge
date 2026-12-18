import { computed, ref, type ComputedRef, type Ref } from "vue";
import { ClientError, type ProgramApiClient, type RunResult } from "../api/programClient";
import { drawflowToGraph, graphToDrawflow } from "../domain/drawflowCodec";
import {
  canAddBlock,
  formatNodeSummary,
  nextNonOverlappingPosition,
  validateConnection,
  validateProgramName,
} from "../domain/guardrails";
import {
  BLOCK_CATALOG,
  MAX_NODES,
  type Graph,
  type GraphNode,
  type NodeData,
  type NodeKind,
  type Position,
  type ProgramSummary,
  createDefaultNode,
  createEdgeId,
  createStarterGraph,
} from "../domain/programModel";
import { previewProgram, type PreviewResult } from "../domain/pythonPreview";

export interface BannerError {
  message: string;
  canRetry: boolean;
}

export type PendingDiscard =
  { kind: "new" } | { kind: "load"; programId: string; programName?: string };

export interface WiringSession {
  nodeId: string;
}

export interface CopyStatus {
  kind: "success" | "error";
  message: string;
}

type BannerSource = "list" | "load" | "save" | "run" | null;

export interface EditorWorkspace {
  programId: Readonly<Ref<string | null>>;
  programName: Readonly<Ref<string>>;
  graph: Readonly<Ref<Graph>>;
  isDirty: ComputedRef<boolean>;
  selectedNodeId: Readonly<Ref<string | null>>;
  zoom: Readonly<Ref<number>>;
  pan: Readonly<Ref<Position>>;
  savedPrograms: Readonly<Ref<ProgramSummary[]>>;
  isDrawerOpen: Readonly<Ref<boolean>>;
  isCodePanelOpen: Readonly<Ref<boolean>>;
  isLoadingList: Readonly<Ref<boolean>>;
  isBusy: Readonly<Ref<boolean>>;
  isRunning: Readonly<Ref<boolean>>;
  codePreview: ComputedRef<PreviewResult>;
  runResult: Readonly<Ref<RunResult | null>>;
  isRunOutdated: Readonly<Ref<boolean>>;
  highlightedBlockIds: Readonly<Ref<string[]>>;
  copyStatus: Readonly<Ref<CopyStatus | null>>;
  nameError: Readonly<Ref<string | null>>;
  bannerError: Readonly<Ref<BannerError | null>>;
  liveAnnouncement: Readonly<Ref<string>>;
  announcementPriority: Readonly<Ref<"polite" | "assertive">>;
  pendingDiscard: Readonly<Ref<PendingDiscard | null>>;
  isShortcutsOpen: Readonly<Ref<boolean>>;
  wiringSession: Readonly<Ref<WiringSession | null>>;
  blockCount: ComputedRef<number>;
  canAddMore: ComputedRef<boolean>;
  hasStartBlock: ComputedRef<boolean>;
  addBlock(kind: NodeKind, pos?: Position): GraphNode | null;
  updateNodeData(nodeId: string, patch: Partial<NodeData>): void;
  moveNode(nodeId: string, pos: Position): void;
  nudgeSelectedNode(dx: number, dy: number): void;
  deleteNode(nodeId: string): void;
  connectPorts(sourceId: string, sourcePort: string, targetId: string, targetPort: string): boolean;
  disconnectEdge(edgeId: string): void;
  disconnectPorts(sourceId: string, sourcePort: string, targetId: string, targetPort: string): void;
  selectNode(nodeId: string | null): void;
  cycleFocusNode(direction: 1 | -1): void;
  openWiringSession(nodeId: string): void;
  closeWiringSession(): void;
  setProgramName(name: string): void;
  requestNewProgram(): Promise<void>;
  requestLoadProgram(id: string): Promise<void>;
  confirmDiscard(): Promise<void>;
  cancelDiscard(): void;
  saveProgram(): Promise<boolean>;
  saveAsNewProgram(): Promise<boolean>;
  toggleDrawer(): Promise<void>;
  openDrawer(): Promise<void>;
  closeDrawer(): void;
  openCodePanel(): void;
  closeCodePanel(): void;
  toggleCodePanel(): void;
  setCompactViewport(compact: boolean): void;
  runProgram(): Promise<RunResult | null>;
  clearRunResults(): void;
  highlightBlock(blockId: string): void;
  clearBlockHighlights(): void;
  reportCopyStatus(kind: "success" | "error", message: string): void;
  refreshSavedPrograms(): Promise<void>;
  zoomIn(): void;
  zoomOut(): void;
  resetView(): void;
  setZoom(value: number): void;
  setPan(pos: Position): void;
  openShortcuts(): void;
  closeShortcuts(): void;
  retryBannerAction(): Promise<void>;
  dismissBannerError(): void;
  shouldWarnBeforeUnload(): boolean;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.1;

function clampZoom(value: number): number {
  const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
  return Math.round(clamped * 100) / 100;
}

function toSafeClientError(err: unknown): ClientError {
  if (err instanceof ClientError) {
    return err;
  }
  return new ClientError({
    kind: "server",
    code: "unexpected_error",
    message: "Something went wrong while contacting the program service. Please try again.",
  });
}

function cloneGraph(g: Graph): Graph {
  return {
    nodes: g.nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      data: { ...n.data },
      ...(n.position ? { position: { x: n.position.x, y: n.position.y } } : {}),
    })),
    edges: g.edges.map((e) => ({ ...e })),
  };
}

function nodeDataEqual(a: NodeData, b: NodeData): boolean {
  const keysA = Object.keys(a) as Array<keyof NodeData>;
  const keysB = Object.keys(b) as Array<keyof NodeData>;
  if (keysA.length !== keysB.length) {
    return false;
  }
  return keysA.every((k) => a[k] === b[k]);
}

function hydrateMissingPositions(g: Graph): Graph {
  const hasMissing = g.nodes.some(
    (n) => !n.position || !Number.isFinite(n.position.x) || !Number.isFinite(n.position.y),
  );
  if (!hasMissing) {
    return g;
  }
  const { exportData } = graphToDrawflow(g);
  const hydrated = drawflowToGraph(exportData);
  const posById = new Map<string, Position>();
  for (const node of hydrated.nodes) {
    if (node.position) {
      posById.set(node.id, node.position);
    }
  }
  return {
    nodes: g.nodes.map((n) => {
      if (n.position && Number.isFinite(n.position.x) && Number.isFinite(n.position.y)) {
        return n;
      }
      const fallback = posById.get(n.id);
      return fallback ? { ...n, position: { x: fallback.x, y: fallback.y } } : n;
    }),
    edges: g.edges,
  };
}

export function useEditorWorkspace(client: ProgramApiClient): EditorWorkspace {
  const starter = createStarterGraph();

  const programId = ref<string | null>(null);
  const programName = ref("");
  const cleanProgramName = ref("");
  const graph = ref<Graph>(starter);
  const graphDirty = ref(false);
  const selectedNodeId = ref<string | null>(starter.nodes[0]?.id ?? null);
  const zoom = ref(1);
  const pan = ref<Position>({ x: 0, y: 0 });
  const savedPrograms = ref<ProgramSummary[]>([]);
  const isDrawerOpen = ref(false);
  const isCodePanelOpen = ref(true);
  const isLoadingList = ref(false);
  const isBusy = ref(false);
  const isRunning = ref(false);
  const runResult = ref<RunResult | null>(null);
  const isRunOutdated = ref(false);
  const highlightedBlockIds = ref<string[]>([]);
  const copyStatus = ref<CopyStatus | null>(null);
  const nameError = ref<string | null>(null);
  const bannerError = ref<BannerError | null>(null);
  const liveAnnouncement = ref("");
  const announcementPriority = ref<"polite" | "assertive">("polite");
  const pendingDiscard = ref<PendingDiscard | null>(null);
  const isShortcutsOpen = ref(false);
  const wiringSession = ref<WiringSession | null>(null);

  let retryHandler: (() => Promise<void>) | null = null;
  let bannerSource: BannerSource = null;
  let graphRevision = 0;
  let workspaceEpoch = 0;
  let isCompactViewport = false;
  let codePanelWasOpenBeforeSwap = true;
  let listRequestSeq = 0;
  let activeListRequests = 0;
  let idSeq = 2;

  const isDirty = computed(() => graphDirty.value || programName.value !== cleanProgramName.value);
  const blockCount = computed(() => graph.value.nodes.length);
  const canAddMore = computed(() => graph.value.nodes.length < MAX_NODES);
  const hasStartBlock = computed(() => graph.value.nodes.some((n) => n.kind === "start"));
  const codePreview = computed<PreviewResult>(() => previewProgram(graph.value));

  function announce(message: string, priority: "polite" | "assertive" = "polite"): void {
    announcementPriority.value = priority;
    liveAnnouncement.value = message;
  }

  function setBanner(
    message: string,
    source: Exclude<BannerSource, null>,
    retry?: () => Promise<void>,
  ): void {
    bannerSource = source;
    retryHandler = retry ?? null;
    bannerError.value = { message, canRetry: Boolean(retry) };
    announce(message, "assertive");
  }

  function dismissBannerError(): void {
    bannerSource = null;
    retryHandler = null;
    bannerError.value = null;
  }

  function clearRunArtifacts(): void {
    workspaceEpoch += 1;
    runResult.value = null;
    isRunOutdated.value = false;
    highlightedBlockIds.value = [];
    copyStatus.value = null;
    isRunning.value = false;
    if (bannerSource === "run") {
      dismissBannerError();
    }
  }

  function markGraphMutated(mutatedBlockId?: string): void {
    graphRevision += 1;
    graphDirty.value = true;
    copyStatus.value = null;
    if (runResult.value !== null || isRunning.value) {
      isRunOutdated.value = true;
    }
    if (highlightedBlockIds.value.length > 0) {
      if (mutatedBlockId) {
        const next = highlightedBlockIds.value.filter((id) => id !== mutatedBlockId);
        if (next.length !== highlightedBlockIds.value.length) {
          highlightedBlockIds.value = next;
        }
      }
      if (codePreview.value.status !== "invalid" && highlightedBlockIds.value.length > 0) {
        highlightedBlockIds.value = [];
      }
    }
  }

  function nextNodeId(kind: NodeKind): string {
    const existing = new Set(graph.value.nodes.map((n) => n.id));
    let candidate = `${kind}-${idSeq}`;
    while (existing.has(candidate)) {
      idSeq += 1;
      candidate = `${kind}-${idSeq}`;
    }
    idSeq += 1;
    return candidate;
  }

  function addBlock(kind: NodeKind, pos?: Position): GraphNode | null {
    const check = canAddBlock(graph.value, kind);
    if (!check.ok) {
      announce(check.message, "assertive");
      return null;
    }

    const position =
      pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)
        ? { x: Math.round(pos.x), y: Math.round(pos.y) }
        : nextNonOverlappingPosition(graph.value);

    const node = createDefaultNode(kind, nextNodeId(kind), position);
    graph.value = {
      nodes: [...graph.value.nodes, node],
      edges: graph.value.edges,
    };
    selectedNodeId.value = node.id;
    markGraphMutated();
    announce(
      `Added ${BLOCK_CATALOG[kind].label} block (${graph.value.nodes.length} of ${MAX_NODES}).`,
    );
    return node;
  }

  function updateNodeData(nodeId: string, patch: Partial<NodeData>): void {
    const idx = graph.value.nodes.findIndex((n) => n.id === nodeId);
    if (idx < 0) {
      return;
    }
    const current = graph.value.nodes[idx]!;
    const nextData: NodeData = { ...current.data };

    for (const [key, val] of Object.entries(patch) as Array<
      [keyof NodeData, NodeData[keyof NodeData]]
    >) {
      if (val === undefined) {
        delete nextData[key];
      } else if (typeof val === "number") {
        if (Number.isFinite(val)) {
          (nextData as Record<string, unknown>)[key] = val;
        }
      } else {
        (nextData as Record<string, unknown>)[key] = val;
      }
    }

    if (nodeDataEqual(current.data, nextData)) {
      return;
    }

    const updatedNodes = [...graph.value.nodes];
    updatedNodes[idx] = { ...current, data: nextData };
    graph.value = {
      nodes: updatedNodes,
      edges: graph.value.edges,
    };
    markGraphMutated(nodeId);
  }

  function moveNode(nodeId: string, pos: Position): void {
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      return;
    }
    const idx = graph.value.nodes.findIndex((n) => n.id === nodeId);
    if (idx < 0) {
      return;
    }
    const current = graph.value.nodes[idx]!;
    const nextPos: Position = { x: Math.round(pos.x), y: Math.round(pos.y) };
    if (current.position && current.position.x === nextPos.x && current.position.y === nextPos.y) {
      return;
    }
    const updatedNodes = [...graph.value.nodes];
    updatedNodes[idx] = { ...current, position: nextPos };
    graph.value = {
      nodes: updatedNodes,
      edges: graph.value.edges,
    };
    markGraphMutated();
  }

  function nudgeSelectedNode(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
      return;
    }
    if (!selectedNodeId.value) {
      return;
    }
    const node = graph.value.nodes.find((n) => n.id === selectedNodeId.value);
    if (!node) {
      return;
    }
    const curX = node.position?.x ?? 0;
    const curY = node.position?.y ?? 0;
    const nextPos = { x: Math.round(curX + dx), y: Math.round(curY + dy) };
    if (node.position && node.position.x === nextPos.x && node.position.y === nextPos.y) {
      return;
    }
    moveNode(node.id, nextPos);
    announce(`Moved ${BLOCK_CATALOG[node.kind].label} to (${nextPos.x}, ${nextPos.y}).`);
  }

  function deleteNode(nodeId: string): void {
    const idx = graph.value.nodes.findIndex((n) => n.id === nodeId);
    if (idx < 0) {
      return;
    }
    const removed = graph.value.nodes[idx]!;
    const remainingNodes = graph.value.nodes.filter((n) => n.id !== nodeId);
    const remainingEdges = graph.value.edges.filter(
      (e) => e.source !== nodeId && e.target !== nodeId,
    );

    graph.value = {
      nodes: remainingNodes,
      edges: remainingEdges,
    };

    if (wiringSession.value?.nodeId === nodeId) {
      wiringSession.value = null;
    }

    if (selectedNodeId.value === nodeId) {
      const neighbor = remainingNodes[idx] ?? remainingNodes[idx - 1] ?? null;
      selectedNodeId.value = neighbor ? neighbor.id : null;
    }

    markGraphMutated(nodeId);
    announce(`Deleted ${BLOCK_CATALOG[removed.kind].label} block.`);
  }

  function connectPorts(
    sourceId: string,
    sourcePort: string,
    targetId: string,
    targetPort: string,
  ): boolean {
    const check = validateConnection(graph.value, {
      source: sourceId,
      source_port: sourcePort,
      target: targetId,
      target_port: targetPort,
    });
    if (!check.ok) {
      announce(check.message, "assertive");
      return false;
    }

    const edge = {
      id: createEdgeId(sourceId, sourcePort, targetId, targetPort),
      source: sourceId,
      source_port: sourcePort,
      target: targetId,
      target_port: targetPort,
    };
    graph.value = {
      nodes: graph.value.nodes,
      edges: [...graph.value.edges, edge],
    };
    markGraphMutated(sourceId);
    if (targetId !== sourceId && highlightedBlockIds.value.includes(targetId)) {
      highlightedBlockIds.value = highlightedBlockIds.value.filter((id) => id !== targetId);
    }

    const srcNode = graph.value.nodes.find((n) => n.id === sourceId);
    const tgtNode = graph.value.nodes.find((n) => n.id === targetId);
    const srcLabel = srcNode ? BLOCK_CATALOG[srcNode.kind].label : sourceId;
    const tgtLabel = tgtNode ? BLOCK_CATALOG[tgtNode.kind].label : targetId;
    announce(`Connected ${srcLabel} (${sourcePort}) to ${tgtLabel} (${targetPort}).`);
    return true;
  }

  function disconnectEdge(edgeId: string): void {
    const targetEdge = graph.value.edges.find((e) => e.id === edgeId);
    if (!targetEdge) {
      return;
    }
    const remaining = graph.value.edges.filter((e) => e.id !== edgeId);
    graph.value = {
      nodes: graph.value.nodes,
      edges: remaining,
    };
    markGraphMutated(targetEdge.source);
    if (highlightedBlockIds.value.includes(targetEdge.target)) {
      highlightedBlockIds.value = highlightedBlockIds.value.filter(
        (id) => id !== targetEdge.target,
      );
    }
    announce("Disconnected wire.");
  }

  function disconnectPorts(
    sourceId: string,
    sourcePort: string,
    targetId: string,
    targetPort: string,
  ): void {
    const edge = graph.value.edges.find(
      (e) =>
        e.source === sourceId &&
        e.source_port === sourcePort &&
        e.target === targetId &&
        e.target_port === targetPort,
    );
    if (edge) {
      disconnectEdge(edge.id);
    }
  }

  function selectNode(nodeId: string | null): void {
    if (nodeId === null) {
      selectedNodeId.value = null;
      return;
    }
    const found = graph.value.nodes.find((n) => n.id === nodeId);
    if (!found) {
      return;
    }
    selectedNodeId.value = found.id;
  }

  function cycleFocusNode(direction: 1 | -1): void {
    const nodes = graph.value.nodes;
    if (nodes.length === 0) {
      selectedNodeId.value = null;
      return;
    }
    const currentIdx = nodes.findIndex((n) => n.id === selectedNodeId.value);
    const nextIdx = currentIdx < 0 ? 0 : (currentIdx + direction + nodes.length) % nodes.length;
    const nextNode = nodes[nextIdx]!;
    selectedNodeId.value = nextNode.id;
    announce(`Focused ${formatNodeSummary(nextNode)}.`);
  }

  function openWiringSession(nodeId: string): void {
    if (!graph.value.nodes.some((n) => n.id === nodeId)) {
      return;
    }
    selectedNodeId.value = nodeId;
    wiringSession.value = { nodeId };
  }

  function closeWiringSession(): void {
    wiringSession.value = null;
  }

  function setProgramName(name: string): void {
    programName.value = name;
    if (nameError.value !== null) {
      nameError.value = null;
    }
  }

  function resetToNewProgram(): void {
    const fresh = createStarterGraph();
    programId.value = null;
    programName.value = "";
    cleanProgramName.value = "";
    graph.value = fresh;
    graphRevision += 1;
    graphDirty.value = false;
    selectedNodeId.value = fresh.nodes[0]?.id ?? null;
    wiringSession.value = null;
    nameError.value = null;
    clearRunArtifacts();
    dismissBannerError();
    announce("Started a new program with a starter Start block.");
  }

  async function fetchSavedPrograms(opts: {
    preserveBanner: boolean;
    surfaceErrors: boolean;
  }): Promise<void> {
    const seq = ++listRequestSeq;
    activeListRequests += 1;
    isLoadingList.value = true;
    try {
      const list = await client.listPrograms();
      if (seq === listRequestSeq) {
        savedPrograms.value = list;
        if (!opts.preserveBanner && bannerSource === "list") {
          dismissBannerError();
        }
      }
    } catch (err) {
      if (opts.surfaceErrors && seq === listRequestSeq) {
        const ce = toSafeClientError(err);
        setBanner(ce.message, "list", () => refreshSavedPrograms());
      }
    } finally {
      activeListRequests = Math.max(0, activeListRequests - 1);
      if (activeListRequests === 0) {
        isLoadingList.value = false;
      }
    }
  }

  async function refreshSavedPrograms(): Promise<void> {
    await fetchSavedPrograms({ preserveBanner: false, surfaceErrors: true });
  }

  async function executeLoadProgram(id: string): Promise<void> {
    if (isBusy.value) {
      return;
    }
    isBusy.value = true;
    try {
      const loaded = await client.getProgram(id);
      const hydrated = hydrateMissingPositions(cloneGraph(loaded.graph));
      programId.value = loaded.id;
      programName.value = loaded.name;
      cleanProgramName.value = loaded.name;
      graph.value = hydrated;
      graphRevision += 1;
      graphDirty.value = false;
      selectedNodeId.value = hydrated.nodes[0]?.id ?? null;
      wiringSession.value = null;
      nameError.value = null;
      clearRunArtifacts();
      dismissBannerError();
      announce(`Loaded program "${loaded.name}".`);
    } catch (err) {
      const ce = toSafeClientError(err);
      if (ce.kind === "not_found") {
        setBanner(ce.message, "load");
        await fetchSavedPrograms({ preserveBanner: true, surfaceErrors: false });
      } else {
        const failedRevision = graphRevision;
        const failedName = programName.value;
        setBanner(ce.message, "load", async () => {
          if (graphRevision === failedRevision && programName.value === failedName) {
            await executeLoadProgram(id);
          } else {
            await requestLoadProgram(id);
          }
        });
      }
    } finally {
      isBusy.value = false;
    }
  }

  async function requestNewProgram(): Promise<void> {
    if (isBusy.value) {
      return;
    }
    if (isDirty.value) {
      pendingDiscard.value = { kind: "new" };
      return;
    }
    resetToNewProgram();
  }

  async function requestLoadProgram(id: string): Promise<void> {
    if (isBusy.value) {
      return;
    }
    if (isDirty.value) {
      const summary = savedPrograms.value.find((p) => p.id === id);
      pendingDiscard.value = { kind: "load", programId: id, programName: summary?.name };
      return;
    }
    await executeLoadProgram(id);
  }

  async function confirmDiscard(): Promise<void> {
    if (isBusy.value) {
      return;
    }
    const pending = pendingDiscard.value;
    if (!pending) {
      return;
    }
    pendingDiscard.value = null;
    if (pending.kind === "new") {
      resetToNewProgram();
      return;
    }
    await executeLoadProgram(pending.programId);
  }

  function cancelDiscard(): void {
    pendingDiscard.value = null;
    announce("Kept current unsaved edits.");
  }

  async function performSave(asNew: boolean): Promise<boolean> {
    if (isBusy.value) {
      return false;
    }
    const nameCheck = validateProgramName(programName.value);
    if (!nameCheck.ok) {
      nameError.value = nameCheck.message;
      announce(nameCheck.message, "assertive");
      return false;
    }

    nameError.value = null;
    isBusy.value = true;
    const savedRevision = graphRevision;
    const submittedRawName = programName.value;
    const payloadGraph = cloneGraph(graph.value);

    try {
      const saved =
        asNew || programId.value === null
          ? await client.createProgram(nameCheck.trimmed, payloadGraph)
          : await client.updateProgram(programId.value, nameCheck.trimmed, payloadGraph);

      programId.value = saved.id;
      cleanProgramName.value = saved.name;
      if (programName.value === submittedRawName) {
        programName.value = saved.name;
      }
      if (graphRevision === savedRevision) {
        graphDirty.value = false;
      }
      dismissBannerError();
      announce(asNew ? `Saved new copy "${saved.name}".` : `Saved program "${saved.name}".`);

      // Best-effort refresh of Saved Programs via shared sequence-guarded helper.
      await fetchSavedPrograms({ preserveBanner: true, surfaceErrors: false });
      return true;
    } catch (err) {
      const ce = toSafeClientError(err);
      if (ce.kind === "validation") {
        setBanner(ce.message, "save");
      } else if (ce.kind === "not_found") {
        setBanner(ce.message, "save");
        await fetchSavedPrograms({ preserveBanner: true, surfaceErrors: false });
      } else {
        setBanner(ce.message, "save", async () => {
          await performSave(asNew);
        });
      }
      return false;
    } finally {
      isBusy.value = false;
    }
  }

  async function saveProgram(): Promise<boolean> {
    return performSave(false);
  }

  async function saveAsNewProgram(): Promise<boolean> {
    return performSave(true);
  }

  async function openDrawer(): Promise<void> {
    if (isCompactViewport && !isDrawerOpen.value) {
      codePanelWasOpenBeforeSwap = isCodePanelOpen.value;
      if (isCodePanelOpen.value) {
        isCodePanelOpen.value = false;
      }
    }
    isDrawerOpen.value = true;
    await refreshSavedPrograms();
  }

  function closeDrawer(): void {
    isDrawerOpen.value = false;
    if (isCompactViewport && codePanelWasOpenBeforeSwap) {
      isCodePanelOpen.value = true;
    }
  }

  async function toggleDrawer(): Promise<void> {
    if (isDrawerOpen.value) {
      closeDrawer();
    } else {
      await openDrawer();
    }
  }

  function openCodePanel(): void {
    if (isCompactViewport && isDrawerOpen.value) {
      isDrawerOpen.value = false;
    }
    isCodePanelOpen.value = true;
    codePanelWasOpenBeforeSwap = true;
  }

  function closeCodePanel(): void {
    isCodePanelOpen.value = false;
    codePanelWasOpenBeforeSwap = false;
  }

  function toggleCodePanel(): void {
    if (isCodePanelOpen.value) {
      closeCodePanel();
    } else {
      openCodePanel();
    }
  }

  function setCompactViewport(compact: boolean): void {
    isCompactViewport = compact;
    if (compact && isDrawerOpen.value && isCodePanelOpen.value) {
      codePanelWasOpenBeforeSwap = true;
      isCodePanelOpen.value = false;
    }
  }

  function highlightBlock(blockId: string): void {
    if (!graph.value.nodes.some((n) => n.id === blockId)) {
      return;
    }
    selectedNodeId.value = blockId;
    if (!highlightedBlockIds.value.includes(blockId)) {
      highlightedBlockIds.value = [...highlightedBlockIds.value, blockId];
    }
    const node = graph.value.nodes.find((n) => n.id === blockId);
    if (node) {
      announce(`Highlighted ${formatNodeSummary(node)}.`);
    }
  }

  function clearBlockHighlights(): void {
    highlightedBlockIds.value = [];
  }

  function clearRunResults(): void {
    runResult.value = null;
    isRunOutdated.value = false;
    highlightedBlockIds.value = [];
    if (bannerSource === "run") {
      dismissBannerError();
    }
    announce("Cleared run results.");
  }

  function reportCopyStatus(kind: "success" | "error", message: string): void {
    copyStatus.value = { kind, message };
    announce(message, kind === "error" ? "assertive" : "polite");
  }

  async function runProgram(): Promise<RunResult | null> {
    if (!isCodePanelOpen.value) {
      openCodePanel();
    }
    if (isRunning.value) {
      return null;
    }

    const preview = codePreview.value;
    if (preview.status === "invalid") {
      const ids = Array.from(
        new Set(preview.issues.map((i) => i.block_id).filter((id): id is string => Boolean(id))),
      );
      highlightedBlockIds.value = ids;
      if (ids[0]) {
        selectedNodeId.value = ids[0];
      }
      if (runResult.value !== null) {
        isRunOutdated.value = true;
      }
      announce(
        `Cannot run program: ${preview.issues.length} validation ${preview.issues.length === 1 ? "issue" : "issues"} to fix.`,
        "assertive",
      );
      return null;
    }

    const wasOutdated = isRunOutdated.value;
    if (bannerSource === "run") {
      dismissBannerError();
    }
    highlightedBlockIds.value = [];
    isRunOutdated.value = false;

    const submittedRevision = graphRevision;
    const submittedEpoch = workspaceEpoch;
    const payloadGraph = cloneGraph(graph.value);

    isRunning.value = true;
    announce("Running program…");

    try {
      const result = await client.runDraft(payloadGraph);
      if (workspaceEpoch !== submittedEpoch) {
        return null;
      }
      runResult.value = result;
      if (graphRevision !== submittedRevision) {
        isRunOutdated.value = true;
      }
      if (result.status === "succeeded") {
        announce("Program run succeeded.");
      } else {
        const label =
          result.status === "timeout"
            ? "Program timed out."
            : result.status === "resource_limit"
              ? "Program reached the memory limit."
              : "Program stopped with a runtime error.";
        announce(result.error?.message ?? label, "assertive");
      }
      return result;
    } catch (err) {
      if (workspaceEpoch !== submittedEpoch) {
        return null;
      }
      if (runResult.value !== null && (wasOutdated || graphRevision !== submittedRevision)) {
        isRunOutdated.value = true;
      }
      const ce = toSafeClientError(err);
      if (ce.kind === "validation" && ce.details && ce.details.length > 0) {
        const ids = Array.from(
          new Set(ce.details.map((i) => i.block_id).filter((id): id is string => Boolean(id))),
        );
        highlightedBlockIds.value = ids;
        if (ids[0]) {
          selectedNodeId.value = ids[0];
        }
        setBanner(ce.message, "run");
      } else {
        setBanner(ce.message, "run", async () => {
          await runProgram();
        });
      }
      return null;
    } finally {
      if (workspaceEpoch === submittedEpoch) {
        isRunning.value = false;
      }
    }
  }

  function zoomIn(): void {
    zoom.value = clampZoom(zoom.value + ZOOM_STEP);
    announce(`Zoom set to ${Math.round(zoom.value * 100)}%.`);
  }

  function zoomOut(): void {
    zoom.value = clampZoom(zoom.value - ZOOM_STEP);
    announce(`Zoom set to ${Math.round(zoom.value * 100)}%.`);
  }

  function resetView(): void {
    zoom.value = 1;
    pan.value = { x: 0, y: 0 };
    announce("Reset canvas view to 100%.");
  }

  function setZoom(value: number): void {
    if (!Number.isFinite(value)) {
      return;
    }
    zoom.value = clampZoom(value);
  }

  function setPan(pos: Position): void {
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      return;
    }
    pan.value = { x: Math.round(pos.x), y: Math.round(pos.y) };
  }

  function openShortcuts(): void {
    isShortcutsOpen.value = true;
  }

  function closeShortcuts(): void {
    isShortcutsOpen.value = false;
  }

  async function retryBannerAction(): Promise<void> {
    const fn = retryHandler;
    if (!fn) {
      return;
    }
    await fn();
  }

  function shouldWarnBeforeUnload(): boolean {
    return isDirty.value;
  }

  return {
    programId: computed(() => programId.value),
    programName: computed(() => programName.value),
    graph: computed(() => graph.value),
    isDirty,
    selectedNodeId: computed(() => selectedNodeId.value),
    zoom: computed(() => zoom.value),
    pan: computed(() => pan.value),
    savedPrograms: computed(() => savedPrograms.value),
    isDrawerOpen: computed(() => isDrawerOpen.value),
    isCodePanelOpen: computed(() => isCodePanelOpen.value),
    isLoadingList: computed(() => isLoadingList.value),
    isBusy: computed(() => isBusy.value),
    isRunning: computed(() => isRunning.value),
    codePreview,
    runResult: computed(() => runResult.value),
    isRunOutdated: computed(() => isRunOutdated.value),
    highlightedBlockIds: computed(() => highlightedBlockIds.value),
    copyStatus: computed(() => copyStatus.value),
    nameError: computed(() => nameError.value),
    bannerError: computed(() => bannerError.value),
    liveAnnouncement: computed(() => liveAnnouncement.value),
    announcementPriority: computed(() => announcementPriority.value),
    pendingDiscard: computed(() => pendingDiscard.value),
    isShortcutsOpen: computed(() => isShortcutsOpen.value),
    wiringSession: computed(() => wiringSession.value),
    blockCount,
    canAddMore,
    hasStartBlock,
    addBlock,
    updateNodeData,
    moveNode,
    nudgeSelectedNode,
    deleteNode,
    connectPorts,
    disconnectEdge,
    disconnectPorts,
    selectNode,
    cycleFocusNode,
    openWiringSession,
    closeWiringSession,
    setProgramName,
    requestNewProgram,
    requestLoadProgram,
    confirmDiscard,
    cancelDiscard,
    saveProgram,
    saveAsNewProgram,
    toggleDrawer,
    openDrawer,
    closeDrawer,
    openCodePanel,
    closeCodePanel,
    toggleCodePanel,
    setCompactViewport,
    runProgram,
    clearRunResults,
    highlightBlock,
    clearBlockHighlights,
    reportCopyStatus,
    refreshSavedPrograms,
    zoomIn,
    zoomOut,
    resetView,
    setZoom,
    setPan,
    openShortcuts,
    closeShortcuts,
    retryBannerAction,
    dismissBannerError,
    shouldWarnBeforeUnload,
  };
}
