import {
  BLOCK_CATALOG,
  type Graph,
  type GraphEdge,
  type GraphNode,
  type NodeData,
  type NodeKind,
  type Position,
  createEdgeId,
  isNodeKind,
} from "./programModel";

export interface DrawflowNodeMeta {
  canonicalId: string;
  kind: NodeKind;
  nodeData: NodeData;
  edgeIds: Record<string, string>;
  edgeOrders?: Record<string, number>;
}

export interface DrawflowConnectionEntry {
  node: string;
  input?: string;
  output?: string;
}

export interface DrawflowPortEntry {
  connections: DrawflowConnectionEntry[];
}

export interface DrawflowNodeExport {
  id: number;
  name: string;
  data: DrawflowNodeMeta;
  class: string;
  html: string;
  typenode: boolean | string;
  inputs: Record<string, DrawflowPortEntry>;
  outputs: Record<string, DrawflowPortEntry>;
  pos_x: number;
  pos_y: number;
}

export interface DrawflowExportData {
  drawflow: {
    Home: {
      data: Record<string, DrawflowNodeExport>;
    };
  };
}

export interface GraphToDrawflowResult {
  exportData: DrawflowExportData;
  canonicalToDfId: Record<string, string>;
  dfToCanonicalId: Record<string, string>;
}

export function portToDrawflowSlot(
  kind: NodeKind,
  direction: "in" | "out",
  portName: string,
): string | null {
  const spec = BLOCK_CATALOG[kind];
  const ports = direction === "in" ? spec.inputs : spec.outputs;
  const idx = ports.findIndex((p) => p.name === portName);
  if (idx < 0) {
    return null;
  }
  const prefix = direction === "in" ? "input" : "output";
  return `${prefix}_${idx + 1}`;
}

export function drawflowSlotToPort(
  kind: NodeKind,
  direction: "in" | "out",
  slot: string,
): string | null {
  const prefix = direction === "in" ? "input_" : "output_";
  if (!slot.startsWith(prefix)) {
    return null;
  }
  const indexStr = slot.slice(prefix.length);
  if (!/^[1-9]\d*$/.test(indexStr)) {
    return null;
  }
  const idx = Number(indexStr) - 1;
  const spec = BLOCK_CATALOG[kind];
  const ports = direction === "in" ? spec.inputs : spec.outputs;
  const port = ports[idx];
  return port ? port.name : null;
}

function cloneNodeData(data: NodeData): NodeData {
  const copy: NodeData = {};
  if (data.value !== undefined) copy.value = data.value;
  if (data.name !== undefined) copy.name = data.name;
  if (data.operator !== undefined) copy.operator = data.operator;
  if (data.left !== undefined) copy.left = data.left;
  if (data.right !== undefined) copy.right = data.right;
  if (data.from !== undefined) copy.from = data.from;
  if (data.to !== undefined) copy.to = data.to;
  if (data.text !== undefined) copy.text = data.text;
  if (data.method !== undefined) copy.method = data.method;
  if (data.url !== undefined) copy.url = data.url;
  if (data.body !== undefined) copy.body = data.body;
  return copy;
}

function synthesizePosition(occupied: Position[], startIndex: number): Position {
  const colStep = 280;
  const rowStep = 180;
  const cols = 4;
  const startX = 80;
  const startY = 120;

  for (let i = startIndex; i < startIndex + 200; i += 1) {
    const x = startX + (i % cols) * colStep;
    const y = startY + Math.floor(i / cols) * rowStep;
    const collides = occupied.some((p) => Math.abs(p.x - x) < 40 && Math.abs(p.y - y) < 40);
    if (!collides) {
      return { x, y };
    }
  }
  return { x: startX + occupied.length * 48, y: startY + occupied.length * 48 };
}

function edgeKey(sourcePort: string, targetDfId: string, targetSlot: string): string {
  // Drawflow import() builds CSS attribute selectors `[df-<key>]` for nested keys in node.data,
  // so keys must stay strictly alphanumeric + underscore.
  return `${sourcePort}__${targetDfId}__${targetSlot}`;
}

export function graphToDrawflow(graph: Graph): GraphToDrawflowResult {
  const dataMap: Record<string, DrawflowNodeExport> = {};
  const canonicalToDfId: Record<string, string> = {};
  const dfToCanonicalId: Record<string, string> = {};

  const occupiedPositions: Position[] = [];
  for (const node of graph.nodes) {
    if (node.position && Number.isFinite(node.position.x) && Number.isFinite(node.position.y)) {
      occupiedPositions.push({ x: node.position.x, y: node.position.y });
    }
  }

  let synthCursor = 0;
  graph.nodes.forEach((node, index) => {
    const numericId = index + 1;
    const dfId = String(numericId);
    canonicalToDfId[node.id] = dfId;
    dfToCanonicalId[dfId] = node.id;

    const spec = BLOCK_CATALOG[node.kind];
    const inputs: Record<string, DrawflowPortEntry> = {};
    spec.inputs.forEach((_, idx) => {
      inputs[`input_${idx + 1}`] = { connections: [] };
    });
    const outputs: Record<string, DrawflowPortEntry> = {};
    spec.outputs.forEach((_, idx) => {
      outputs[`output_${idx + 1}`] = { connections: [] };
    });

    let pos: Position;
    if (node.position && Number.isFinite(node.position.x) && Number.isFinite(node.position.y)) {
      pos = { x: node.position.x, y: node.position.y };
    } else {
      pos = synthesizePosition(occupiedPositions, synthCursor);
      occupiedPositions.push(pos);
      synthCursor += 1;
    }

    dataMap[dfId] = {
      id: numericId,
      name: node.kind,
      data: {
        canonicalId: node.id,
        kind: node.kind,
        nodeData: cloneNodeData(node.data),
        edgeIds: {},
        edgeOrders: {},
      },
      class: `df-block df-block--${node.kind}`,
      html: `<div class="df-node-slot"></div>`,
      typenode: false,
      inputs,
      outputs,
      pos_x: pos.x,
      pos_y: pos.y,
    };
  });

  graph.edges.forEach((edge, edgeIndex) => {
    const srcDfId = canonicalToDfId[edge.source];
    const tgtDfId = canonicalToDfId[edge.target];
    if (!srcDfId || !tgtDfId) {
      return;
    }
    const srcRecord = dataMap[srcDfId];
    const tgtRecord = dataMap[tgtDfId];
    if (!srcRecord || !tgtRecord) {
      return;
    }
    const srcSlot = portToDrawflowSlot(srcRecord.data.kind, "out", edge.source_port);
    const tgtSlot = portToDrawflowSlot(tgtRecord.data.kind, "in", edge.target_port);
    if (!srcSlot || !tgtSlot) {
      return;
    }
    const outPortEntry = srcRecord.outputs[srcSlot];
    const inPortEntry = tgtRecord.inputs[tgtSlot];
    if (!outPortEntry || !inPortEntry) {
      return;
    }

    // DrawFlow native convention: outputs[].connections uses `output` for the target input slot,
    // and inputs[].connections uses `input` for the source output slot.
    outPortEntry.connections.push({ node: tgtDfId, output: tgtSlot });
    inPortEntry.connections.push({ node: srcDfId, input: srcSlot });
    const key = edgeKey(edge.source_port, tgtDfId, tgtSlot);
    srcRecord.data.edgeIds[key] = edge.id;
    if (srcRecord.data.edgeOrders) {
      srcRecord.data.edgeOrders[key] = edgeIndex;
    }
  });

  return {
    exportData: {
      drawflow: {
        Home: {
          data: dataMap,
        },
      },
    },
    canonicalToDfId,
    dfToCanonicalId,
  };
}

export function drawflowToGraph(exportData: DrawflowExportData): Graph {
  const rawNodes = exportData.drawflow?.Home?.data ?? {};
  const entries = Object.entries(rawNodes).sort(([a], [b]) => Number(a) - Number(b));

  const dfIdToMeta = new Map<string, { id: string; kind: NodeKind }>();
  const nodes: GraphNode[] = [];

  for (const [dfId, record] of entries) {
    const meta = record.data;
    const rawKind = meta?.kind ?? record.name;
    if (!isNodeKind(rawKind)) {
      continue;
    }
    const canonicalId =
      meta && typeof meta.canonicalId === "string" && meta.canonicalId.length > 0
        ? meta.canonicalId
        : `node-${dfId}`;
    const nodeData = meta?.nodeData ? cloneNodeData(meta.nodeData) : {};

    dfIdToMeta.set(dfId, { id: canonicalId, kind: rawKind });
    nodes.push({
      id: canonicalId,
      kind: rawKind,
      data: nodeData,
      position: {
        x: Number.isFinite(record.pos_x) ? record.pos_x : 0,
        y: Number.isFinite(record.pos_y) ? record.pos_y : 0,
      },
    });
  }

  const orderedEdges: Array<{ order: number; edge: GraphEdge }> = [];
  let fallbackOrder = 1_000_000;
  for (const [dfId, record] of entries) {
    const srcMeta = dfIdToMeta.get(dfId);
    if (!srcMeta) {
      continue;
    }
    const edgeIds = record.data?.edgeIds ?? {};
    const edgeOrders = record.data?.edgeOrders ?? {};
    for (const [srcSlot, portEntry] of Object.entries(record.outputs ?? {})) {
      const sourcePort = drawflowSlotToPort(srcMeta.kind, "out", srcSlot);
      if (!sourcePort) {
        continue;
      }
      for (const conn of portEntry.connections ?? []) {
        const tgtDfId = String(conn.node);
        const tgtSlot = conn.output ?? conn.input;
        const tgtMeta = dfIdToMeta.get(tgtDfId);
        if (!tgtMeta || !tgtSlot) {
          continue;
        }
        const targetPort = drawflowSlotToPort(tgtMeta.kind, "in", tgtSlot);
        if (!targetPort) {
          continue;
        }
        const key = edgeKey(sourcePort, tgtDfId, tgtSlot);
        const preservedId = edgeIds[key];
        const savedOrder = edgeOrders[key];
        orderedEdges.push({
          order: savedOrder !== undefined ? savedOrder : fallbackOrder++,
          edge: {
            id: preservedId || createEdgeId(srcMeta.id, sourcePort, tgtMeta.id, targetPort),
            source: srcMeta.id,
            source_port: sourcePort,
            target: tgtMeta.id,
            target_port: targetPort,
          },
        });
      }
    }
  }

  orderedEdges.sort((a, b) => a.order - b.order);
  return { nodes, edges: orderedEdges.map((item) => item.edge) };
}
