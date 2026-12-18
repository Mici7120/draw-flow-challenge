import Drawflow from "drawflow";
import { drawflowSlotToPort, graphToDrawflow, portToDrawflowSlot } from "../domain/drawflowCodec";
import { BLOCK_CATALOG, type Graph, type NodeKind, type Position } from "../domain/programModel";

export interface DrawflowCallbacks {
  onNodeMoved(nodeId: string, pos: Position): void;
  onNodeRemoved?(nodeId: string): void;
  onConnectionRequested(
    sourceId: string,
    sourcePort: string,
    targetId: string,
    targetPort: string,
  ): boolean;
  onConnectionRemoved(
    sourceId: string,
    sourcePort: string,
    targetId: string,
    targetPort: string,
  ): void;
  onNodeSelected(nodeId: string | null): void;
  onPanChanged(pan: Position): void;
  onZoomChanged?(zoom: number, pan: Position): void;
}

export interface DrawflowAdapter {
  syncFromGraph(graph: Graph, selectedNodeId: string | null): Map<string, HTMLElement>;
  refreshConnections(): void;
  setZoom(zoom: number): void;
  setPan(pan: Position): void;
  getInternalPositionForTest(nodeId: string): Position | null;
  simulateConnectionForTest(
    sourceId: string,
    sourcePort: string,
    targetId: string,
    targetPort: string,
  ): void;
  destroy(): void;
}

interface RawConnectionEvent {
  output_id: string | number;
  input_id: string | number;
  output_class: string;
  input_class: string;
}

interface RawTranslateEvent {
  x: number;
  y: number;
}

function topologySignature(graph: Graph): string {
  return JSON.stringify({
    nodes: graph.nodes.map((n) => [n.id, n.kind]),
    edges: graph.edges.map((e) => [e.source, e.source_port, e.target, e.target_port]),
  });
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
    return true;
  }
  return target.isContentEditable || Boolean(target.closest('[contenteditable="true"]'));
}

export function createDrawflowAdapter(
  container: HTMLElement,
  callbacks: DrawflowCallbacks,
): DrawflowAdapter {
  const editor = new Drawflow(container);
  editor.reroute = false;
  editor.zoom_min = 0.5;
  editor.zoom_max = 2.0;
  editor.zoom_value = 0.1;
  editor.start();
  // Remove unlabeled DrawFlow host container from Tab order; focus lives on accessible block cards.
  container.tabIndex = -1;

  let canonicalToDfId: Record<string, string> = {};
  let dfToCanonicalId: Record<string, string> = {};
  let dfToKind: Record<string, NodeKind> = {};
  let lastSignature = "";
  let slotMap = new Map<string, HTMLElement>();
  let suppressEvents = false;
  let currentPan: Position = { x: 0, y: 0 };
  let currentZoom = 1;

  // Prevent DrawFlow's native key(e) handler from deleting nodes when Delete/Backspace fires
  // inside inline inputs or on our accessible BlockNodeCard (which manages deletion via workspace).
  // Keep Delete working when an SVG connection wire is selected directly on the canvas.
  const handleContainerKeydownCapture = (event: KeyboardEvent): void => {
    if (event.key !== "Delete" && event.key !== "Backspace") {
      return;
    }
    const target = event.target;
    if (isEditableElement(target)) {
      event.stopPropagation();
      return;
    }
    if (target instanceof HTMLElement && target.closest(".block-card")) {
      // Allow BlockNodeCard's own keydown handler to run, but clear DrawFlow's node_selected
      // so DrawFlow's bubbling listener cannot perform a second unsynchronized DOM deletion.
      editor.node_selected = null;
    }
  };
  container.addEventListener("keydown", handleContainerKeydownCapture, true);

  function applyTransform(): void {
    if (editor.precanvas) {
      editor.precanvas.style.transform = `translate(${currentPan.x}px, ${currentPan.y}px) scale(${editor.zoom})`;
    }
  }

  function decorateNodesAndCollectSlots(graph: Graph): Map<string, HTMLElement> {
    const nextSlots = new Map<string, HTMLElement>();
    for (const node of graph.nodes) {
      const dfId = canonicalToDfId[node.id];
      if (!dfId) {
        continue;
      }
      const nodeEl = container.querySelector<HTMLElement>(`#node-${dfId}`);
      if (!nodeEl) {
        continue;
      }
      nodeEl.dataset.canonicalId = node.id;

      const spec = BLOCK_CATALOG[node.kind];
      spec.inputs.forEach((port, idx) => {
        const dot = nodeEl.querySelector<HTMLElement>(`.input.input_${idx + 1}`);
        if (dot) {
          dot.title = `${port.label} (${port.family} input)`;
          dot.setAttribute("role", "img");
          dot.setAttribute("aria-label", `${spec.label} ${port.label} ${port.family} input`);
          dot.dataset.portFamily = port.family;
          dot.dataset.portName = port.name;
        }
      });
      spec.outputs.forEach((port, idx) => {
        const dot = nodeEl.querySelector<HTMLElement>(`.output.output_${idx + 1}`);
        if (dot) {
          dot.title = `${port.label} (${port.family} output)`;
          dot.setAttribute("role", "img");
          dot.setAttribute("aria-label", `${spec.label} ${port.label} ${port.family} output`);
          dot.dataset.portFamily = port.family;
          dot.dataset.portName = port.name;
        }
      });

      const slot = nodeEl.querySelector<HTMLElement>(".df-node-slot");
      if (slot) {
        nextSlots.set(node.id, slot);
      }
    }
    return nextSlots;
  }

  function applySelectionClass(selectedNodeId: string | null): void {
    const allNodes = container.querySelectorAll<HTMLElement>(".drawflow-node");
    for (const el of allNodes) {
      const isSelected = Boolean(selectedNodeId && el.dataset.canonicalId === selectedNodeId);
      el.classList.toggle("is-canonical-selected", isSelected);
    }
  }

  function resolveConnectionPayload(raw: RawConnectionEvent): {
    sourceId: string;
    sourcePort: string;
    targetId: string;
    targetPort: string;
  } | null {
    const srcDfId = String(raw.output_id);
    const tgtDfId = String(raw.input_id);
    const sourceId = dfToCanonicalId[srcDfId];
    const targetId = dfToCanonicalId[tgtDfId];
    const srcKind = dfToKind[srcDfId];
    const tgtKind = dfToKind[tgtDfId];
    if (!sourceId || !targetId || !srcKind || !tgtKind) {
      return null;
    }
    const sourcePort = drawflowSlotToPort(srcKind, "out", raw.output_class);
    const targetPort = drawflowSlotToPort(tgtKind, "in", raw.input_class);
    if (!sourcePort || !targetPort) {
      return null;
    }
    return { sourceId, sourcePort, targetId, targetPort };
  }

  const handleNodeMoved = (rawId: unknown): void => {
    if (suppressEvents) {
      return;
    }
    const dfId = String(rawId);
    const canonicalId = dfToCanonicalId[dfId];
    if (!canonicalId) {
      return;
    }
    const record = editor.drawflow?.drawflow?.Home?.data?.[dfId];
    if (!record) {
      return;
    }
    if (Number.isFinite(record.pos_x) && Number.isFinite(record.pos_y)) {
      callbacks.onNodeMoved(canonicalId, { x: record.pos_x, y: record.pos_y });
    }
  };

  const handleNodeRemoved = (rawId: unknown): void => {
    if (suppressEvents) {
      return;
    }
    const dfId = String(rawId);
    const canonicalId = dfToCanonicalId[dfId];
    if (canonicalId) {
      callbacks.onNodeRemoved?.(canonicalId);
    }
  };

  const handleConnectionCreated = (payload: unknown): void => {
    if (suppressEvents || !payload || typeof payload !== "object") {
      return;
    }
    const raw = payload as RawConnectionEvent;
    const resolved = resolveConnectionPayload(raw);
    const allowed = resolved
      ? callbacks.onConnectionRequested(
          resolved.sourceId,
          resolved.sourcePort,
          resolved.targetId,
          resolved.targetPort,
        )
      : false;

    if (!allowed) {
      suppressEvents = true;
      try {
        editor.removeSingleConnection(
          raw.output_id,
          raw.input_id,
          raw.output_class,
          raw.input_class,
        );
      } finally {
        suppressEvents = false;
      }
    }
  };

  const handleConnectionRemoved = (payload: unknown): void => {
    if (suppressEvents || !payload || typeof payload !== "object") {
      return;
    }
    const resolved = resolveConnectionPayload(payload as RawConnectionEvent);
    if (resolved) {
      callbacks.onConnectionRemoved(
        resolved.sourceId,
        resolved.sourcePort,
        resolved.targetId,
        resolved.targetPort,
      );
    }
  };

  const handleNodeSelected = (rawId: unknown): void => {
    if (suppressEvents) {
      return;
    }
    const canonicalId = dfToCanonicalId[String(rawId)] ?? null;
    callbacks.onNodeSelected(canonicalId);
  };

  const handleNodeUnselected = (): void => {
    if (suppressEvents) {
      return;
    }
    callbacks.onNodeSelected(null);
  };

  const handleTranslate = (payload: unknown): void => {
    if (suppressEvents || !payload || typeof payload !== "object") {
      return;
    }
    const t = payload as RawTranslateEvent;
    if (Number.isFinite(t.x) && Number.isFinite(t.y)) {
      currentPan = { x: Math.round(t.x), y: Math.round(t.y) };
      callbacks.onPanChanged(currentPan);
    }
  };

  const handleZoom = (rawZoom: unknown): void => {
    if (suppressEvents) {
      return;
    }
    const raw = typeof rawZoom === "number" && Number.isFinite(rawZoom) ? rawZoom : editor.zoom;
    if (!Number.isFinite(raw)) {
      return;
    }
    const nextZoom = Math.round(raw * 100) / 100;
    // DrawFlow dispatches "zoom" before rescaling canvas_x/canvas_y in zoom_refresh().
    const lastZoom =
      Number.isFinite(editor.zoom_last_value) && editor.zoom_last_value !== 0
        ? editor.zoom_last_value
        : 1;
    const nextPanX = Number.isFinite(editor.canvas_x)
      ? Math.round((editor.canvas_x / lastZoom) * raw)
      : currentPan.x;
    const nextPanY = Number.isFinite(editor.canvas_y)
      ? Math.round((editor.canvas_y / lastZoom) * raw)
      : currentPan.y;
    currentZoom = nextZoom;
    currentPan = { x: nextPanX, y: nextPanY };
    callbacks.onZoomChanged?.(currentZoom, currentPan);
  };

  editor.on("nodeMoved", handleNodeMoved);
  editor.on("nodeRemoved", handleNodeRemoved);
  editor.on("connectionCreated", handleConnectionCreated);
  editor.on("connectionRemoved", handleConnectionRemoved);
  editor.on("nodeSelected", handleNodeSelected);
  editor.on("nodeUnselected", handleNodeUnselected);
  editor.on("translate", handleTranslate);
  editor.on("zoom", handleZoom);

  function syncPositionsInPlace(graph: Graph): void {
    const dfData = editor.drawflow?.drawflow?.Home?.data;
    if (!dfData) {
      return;
    }
    for (const node of graph.nodes) {
      if (!node.position) {
        continue;
      }
      const dfId = canonicalToDfId[node.id];
      if (!dfId) {
        continue;
      }
      const record = dfData[dfId];
      if (!record) {
        continue;
      }
      if (record.pos_x === node.position.x && record.pos_y === node.position.y) {
        continue;
      }
      record.pos_x = node.position.x;
      record.pos_y = node.position.y;
      const nodeEl = container.querySelector<HTMLElement>(`#node-${dfId}`);
      if (nodeEl) {
        nodeEl.style.left = `${node.position.x}px`;
        nodeEl.style.top = `${node.position.y}px`;
      }
      try {
        editor.updateConnectionNodes(`node-${dfId}`);
      } catch {
        // Ignore in headless environments without full SVG geometry.
      }
    }
  }

  function refreshConnections(): void {
    for (const dfId of Object.values(canonicalToDfId)) {
      try {
        editor.updateConnectionNodes(`node-${dfId}`);
      } catch {
        // Ignore in headless environments without full SVG geometry.
      }
    }
  }

  function syncFromGraph(graph: Graph, selectedNodeId: string | null): Map<string, HTMLElement> {
    const sig = topologySignature(graph);
    if (sig !== lastSignature) {
      const converted = graphToDrawflow(graph);
      canonicalToDfId = converted.canonicalToDfId;
      dfToCanonicalId = converted.dfToCanonicalId;
      dfToKind = {};
      for (const node of graph.nodes) {
        const dfId = canonicalToDfId[node.id];
        if (dfId) {
          dfToKind[dfId] = node.kind;
        }
      }

      suppressEvents = true;
      try {
        editor.node_selected = null;
        editor.connection_selected = null;
        editor.import(converted.exportData as unknown as Parameters<Drawflow["import"]>[0], false);
      } finally {
        suppressEvents = false;
      }

      lastSignature = sig;
      slotMap = decorateNodesAndCollectSlots(graph);
    } else {
      syncPositionsInPlace(graph);
    }
    applySelectionClass(selectedNodeId);
    return new Map(slotMap);
  }

  function setZoom(zoom: number): void {
    if (!Number.isFinite(zoom)) {
      return;
    }
    const nextZoom = Math.round(zoom * 100) / 100;
    if (nextZoom === currentZoom && Math.round(editor.zoom * 100) / 100 === nextZoom) {
      return;
    }
    currentZoom = nextZoom;
    editor.zoom = nextZoom;
    editor.zoom_last_value = nextZoom;
    applyTransform();
  }

  function setPan(pan: Position): void {
    if (!Number.isFinite(pan.x) || !Number.isFinite(pan.y)) {
      return;
    }
    const nextX = Math.round(pan.x);
    const nextY = Math.round(pan.y);
    // Avoid echoing DrawFlow's own mid-drag translate events back into canvas_x/canvas_y.
    if (
      nextX === currentPan.x &&
      nextY === currentPan.y &&
      Math.round(editor.canvas_x) === nextX &&
      Math.round(editor.canvas_y) === nextY
    ) {
      return;
    }
    currentPan = { x: nextX, y: nextY };
    editor.canvas_x = nextX;
    editor.canvas_y = nextY;
    applyTransform();
  }

  function getInternalPositionForTest(nodeId: string): Position | null {
    const dfId = canonicalToDfId[nodeId];
    if (!dfId) {
      return null;
    }
    const record = editor.drawflow?.drawflow?.Home?.data?.[dfId];
    if (!record) {
      return null;
    }
    return { x: record.pos_x, y: record.pos_y };
  }

  function simulateConnectionForTest(
    sourceId: string,
    sourcePort: string,
    targetId: string,
    targetPort: string,
  ): void {
    const srcDfId = canonicalToDfId[sourceId];
    const tgtDfId = canonicalToDfId[targetId];
    const srcKind = srcDfId ? dfToKind[srcDfId] : undefined;
    const tgtKind = tgtDfId ? dfToKind[tgtDfId] : undefined;
    if (!srcDfId || !tgtDfId || !srcKind || !tgtKind) {
      return;
    }
    const outSlot = portToDrawflowSlot(srcKind, "out", sourcePort);
    const inSlot = portToDrawflowSlot(tgtKind, "in", targetPort);
    if (!outSlot || !inSlot) {
      return;
    }
    editor.addConnection(srcDfId, tgtDfId, outSlot, inSlot);
  }

  function destroy(): void {
    container.removeEventListener("keydown", handleContainerKeydownCapture, true);
    editor.removeListener("nodeMoved", handleNodeMoved);
    editor.removeListener("nodeRemoved", handleNodeRemoved);
    editor.removeListener("connectionCreated", handleConnectionCreated);
    editor.removeListener("connectionRemoved", handleConnectionRemoved);
    editor.removeListener("nodeSelected", handleNodeSelected);
    editor.removeListener("nodeUnselected", handleNodeUnselected);
    editor.removeListener("translate", handleTranslate);
    editor.removeListener("zoom", handleZoom);
    suppressEvents = true;
    try {
      editor.clear();
    } finally {
      suppressEvents = false;
    }
    slotMap.clear();
  }

  return {
    syncFromGraph,
    refreshConnections,
    setZoom,
    setPan,
    getInternalPositionForTest,
    simulateConnectionForTest,
    destroy,
  };
}
