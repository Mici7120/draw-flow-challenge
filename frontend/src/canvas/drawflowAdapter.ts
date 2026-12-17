import Drawflow from "drawflow";
import { drawflowSlotToPort, graphToDrawflow, portToDrawflowSlot } from "../domain/drawflowCodec";
import { BLOCK_CATALOG, type Graph, type NodeKind, type Position } from "../domain/programModel";

export interface DrawflowCallbacks {
  onNodeMoved(nodeId: string, pos: Position): void;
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
}

export interface DrawflowAdapter {
  syncFromGraph(graph: Graph, selectedNodeId: string | null): Map<string, HTMLElement>;
  setZoom(zoom: number): void;
  setPan(pan: Position): void;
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
  const nodesSig = graph.nodes.map((n) => `${n.id}|${n.kind}`).join(";");
  const edgesSig = graph.edges
    .map((e) => `${e.source}:${e.source_port}->${e.target}:${e.target_port}`)
    .join(";");
  return `${nodesSig}#${edgesSig}`;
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

  let canonicalToDfId: Record<string, string> = {};
  let dfToCanonicalId: Record<string, string> = {};
  let dfToKind: Record<string, NodeKind> = {};
  let lastSignature = "";
  let slotMap = new Map<string, HTMLElement>();
  let suppressEvents = false;
  let currentPan: Position = { x: 0, y: 0 };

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
          dot.setAttribute("aria-label", `${spec.label} ${port.label} ${port.family} input`);
          dot.dataset.portFamily = port.family;
          dot.dataset.portName = port.name;
        }
      });
      spec.outputs.forEach((port, idx) => {
        const dot = nodeEl.querySelector<HTMLElement>(`.output.output_${idx + 1}`);
        if (dot) {
          dot.title = `${port.label} (${port.family} output)`;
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
    const exported = editor.export();
    const record = exported.drawflow?.Home?.data?.[dfId];
    if (!record) {
      return;
    }
    if (Number.isFinite(record.pos_x) && Number.isFinite(record.pos_y)) {
      callbacks.onNodeMoved(canonicalId, { x: record.pos_x, y: record.pos_y });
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

  editor.on("nodeMoved", handleNodeMoved);
  editor.on("connectionCreated", handleConnectionCreated);
  editor.on("connectionRemoved", handleConnectionRemoved);
  editor.on("nodeSelected", handleNodeSelected);
  editor.on("nodeUnselected", handleNodeUnselected);
  editor.on("translate", handleTranslate);

  function syncPositionsInPlace(graph: Graph): void {
    const exported = editor.export();
    const dfData = exported.drawflow?.Home?.data;
    for (const node of graph.nodes) {
      if (!node.position) {
        continue;
      }
      const dfId = canonicalToDfId[node.id];
      if (!dfId) {
        continue;
      }
      const nodeEl = container.querySelector<HTMLElement>(`#node-${dfId}`);
      if (nodeEl) {
        nodeEl.style.left = `${node.position.x}px`;
        nodeEl.style.top = `${node.position.y}px`;
      }
      const record = dfData?.[dfId];
      if (record) {
        record.pos_x = node.position.x;
        record.pos_y = node.position.y;
      }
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
    editor.zoom = zoom;
    editor.zoom_refresh();
  }

  function setPan(pan: Position): void {
    if (!Number.isFinite(pan.x) || !Number.isFinite(pan.y)) {
      return;
    }
    currentPan = { x: pan.x, y: pan.y };
    editor.canvas_x = pan.x;
    editor.canvas_y = pan.y;
    if (editor.precanvas) {
      editor.precanvas.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${editor.zoom})`;
    }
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
    editor.removeListener("nodeMoved", handleNodeMoved);
    editor.removeListener("connectionCreated", handleConnectionCreated);
    editor.removeListener("connectionRemoved", handleConnectionRemoved);
    editor.removeListener("nodeSelected", handleNodeSelected);
    editor.removeListener("nodeUnselected", handleNodeUnselected);
    editor.removeListener("translate", handleTranslate);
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
    setZoom,
    setPan,
    simulateConnectionForTest,
    destroy,
  };
}
