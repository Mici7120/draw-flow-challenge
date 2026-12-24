import {
  BLOCK_CATALOG,
  MAX_NAME_LENGTH,
  MAX_NODES,
  type Graph,
  type GraphNode,
  type NodeKind,
  type Position,
} from "./programModel";

export type GuardrailResult =
  { ok: true } | { ok: false; code: "max_nodes_exceeded" | "duplicate_start"; message: string };

export type ConnectionErrorCode =
  | "self_loop"
  | "unknown_node"
  | "unknown_port"
  | "incompatible_ports"
  | "port_occupied"
  | "duplicate_edge"
  | "cycle_detected";

export type ConnectionCheck =
  { ok: true } | { ok: false; code: ConnectionErrorCode; message: string };

export interface CandidateConnection {
  source: string;
  source_port: string;
  target: string;
  target_port: string;
}

export interface CompatibleTarget {
  targetId: string;
  targetPort: string;
  label: string;
}

export type NameValidationResult = { ok: true; trimmed: string } | { ok: false; message: string };

export function canAddBlock(graph: Graph, kind: NodeKind): GuardrailResult {
  if (graph.nodes.length >= MAX_NODES) {
    return {
      ok: false,
      code: "max_nodes_exceeded",
      message: `Cannot add more than ${MAX_NODES} blocks to a program.`,
    };
  }
  if (kind === "start" && graph.nodes.some((n) => n.kind === "start")) {
    return {
      ok: false,
      code: "duplicate_start",
      message: "Only one Start block can be on the canvas at a time.",
    };
  }
  return { ok: true };
}

function wouldCreateCycle(graph: Graph, source: string, target: string): boolean {
  const adjacency = new Map<string, string[]>();
  for (const edge of graph.edges) {
    const list = adjacency.get(edge.source);
    if (list) {
      list.push(edge.target);
    } else {
      adjacency.set(edge.source, [edge.target]);
    }
  }

  const visited = new Set<string>();
  const stack: string[] = [target];
  while (stack.length > 0) {
    const curr = stack.pop();
    if (!curr || visited.has(curr)) {
      continue;
    }
    if (curr === source) {
      return true;
    }
    visited.add(curr);
    const nextNodes = adjacency.get(curr);
    if (nextNodes) {
      for (const next of nextNodes) {
        if (!visited.has(next)) {
          stack.push(next);
        }
      }
    }
  }
  return false;
}

export function validateConnection(graph: Graph, candidate: CandidateConnection): ConnectionCheck {
  const { source, source_port, target, target_port } = candidate;

  if (source === target) {
    return {
      ok: false,
      code: "self_loop",
      message: "A block cannot connect to itself.",
    };
  }

  const sourceNode = graph.nodes.find((n) => n.id === source);
  const targetNode = graph.nodes.find((n) => n.id === target);
  if (!sourceNode || !targetNode) {
    return {
      ok: false,
      code: "unknown_node",
      message: "Cannot connect because one of the blocks no longer exists.",
    };
  }

  const outPort = BLOCK_CATALOG[sourceNode.kind].outputs.find((p) => p.name === source_port);
  const inPort = BLOCK_CATALOG[targetNode.kind].inputs.find((p) => p.name === target_port);
  if (!outPort || !inPort) {
    return {
      ok: false,
      code: "unknown_port",
      message: "Cannot connect an unrecognized port.",
    };
  }

  if (outPort.family !== inPort.family) {
    return {
      ok: false,
      code: "incompatible_ports",
      message: `Cannot connect a ${outPort.family} port (${outPort.label}) to a ${inPort.family} port (${inPort.label}).`,
    };
  }

  const duplicate = graph.edges.some(
    (e) =>
      e.source === source &&
      e.source_port === source_port &&
      e.target === target &&
      e.target_port === target_port,
  );
  if (duplicate) {
    return {
      ok: false,
      code: "duplicate_edge",
      message: "These ports are already connected.",
    };
  }

  if (outPort.maxConnections !== null) {
    const existingOut = graph.edges.filter(
      (e) => e.source === source && e.source_port === source_port,
    ).length;
    if (existingOut >= outPort.maxConnections) {
      return {
        ok: false,
        code: "port_occupied",
        message: `Port "${outPort.label}" already has a wire. Disconnect it first.`,
      };
    }
  }

  if (inPort.maxConnections !== null) {
    const existingIn = graph.edges.filter(
      (e) => e.target === target && e.target_port === target_port,
    ).length;
    if (existingIn >= inPort.maxConnections) {
      return {
        ok: false,
        code: "port_occupied",
        message: `Input port "${inPort.label}" already has a wire. Disconnect it first.`,
      };
    }
  }

  if (wouldCreateCycle(graph, source, target)) {
    return {
      ok: false,
      code: "cycle_detected",
      message: "This connection would create a cycle.",
    };
  }

  return { ok: true };
}

export function formatNodeSummary(node: GraphNode): string {
  const base = BLOCK_CATALOG[node.kind].label;
  if (node.kind === "number" && node.data.value !== undefined) {
    return `${base} (${node.data.value}) [${node.id}]`;
  }
  if (node.kind === "string" && node.data.text !== undefined) {
    const preview = node.data.text.length > 16 ? `${node.data.text.slice(0, 16)}…` : node.data.text;
    return `${base} ("${preview}") [${node.id}]`;
  }
  if (node.kind === "http_request" && node.data.method) {
    return `${base} (${node.data.method.toUpperCase()}) [${node.id}]`;
  }
  if (
    (node.kind === "variable" || node.kind === "assign" || node.kind === "for") &&
    node.data.name
  ) {
    return `${base} (${node.data.name}) [${node.id}]`;
  }
  if ((node.kind === "math" || node.kind === "if_else") && node.data.operator) {
    return `${base} (${node.data.operator}) [${node.id}]`;
  }
  return `${base} [${node.id}]`;
}

export function listCompatibleTargets(
  graph: Graph,
  sourceId: string,
  sourcePort: string,
): CompatibleTarget[] {
  const targets: CompatibleTarget[] = [];
  for (const node of graph.nodes) {
    if (node.id === sourceId) {
      continue;
    }
    const spec = BLOCK_CATALOG[node.kind];
    for (const input of spec.inputs) {
      const check = validateConnection(graph, {
        source: sourceId,
        source_port: sourcePort,
        target: node.id,
        target_port: input.name,
      });
      if (check.ok) {
        targets.push({
          targetId: node.id,
          targetPort: input.name,
          label: `${formatNodeSummary(node)} → ${input.label}`,
        });
      }
    }
  }
  return targets;
}

export function isValuePortWired(graph: Graph, nodeId: string, portName: string): boolean {
  return graph.edges.some((e) => e.target === nodeId && e.target_port === portName);
}

export function validateProgramName(raw: string): NameValidationResult {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { ok: false, message: "Enter a program name before saving." };
  }
  const codePoints = [...trimmed].length;
  if (codePoints > MAX_NAME_LENGTH) {
    return {
      ok: false,
      message: `Program name must be at most ${MAX_NAME_LENGTH} characters (currently ${codePoints}).`,
    };
  }
  return { ok: true, trimmed };
}

export function nextNonOverlappingPosition(graph: Graph): Position {
  const colStep = 280;
  const rowStep = 180;
  const cols = 4;
  const startX = 80;
  const startY = 120;

  for (let idx = 0; idx < MAX_NODES + 20; idx += 1) {
    const x = startX + (idx % cols) * colStep;
    const y = startY + Math.floor(idx / cols) * rowStep;
    const overlaps = graph.nodes.some((n) => {
      if (!n.position) {
        return false;
      }
      return Math.abs(n.position.x - x) < 40 && Math.abs(n.position.y - y) < 40;
    });
    if (!overlaps) {
      return { x, y };
    }
  }

  return { x: startX + graph.nodes.length * 48, y: startY + graph.nodes.length * 48 };
}
