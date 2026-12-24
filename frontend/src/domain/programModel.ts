export type NodeKind =
  | "start"
  | "code_block"
  | "number"
  | "variable"
  | "assign"
  | "math"
  | "if_else"
  | "for"
  | "output"
  | "string"
  | "concat"
  | "http_request";

export type MathOperator = "+" | "-" | "*" | "/";
export type CompareOperator = "==" | "!=" | "<" | "<=" | ">" | ">=";
export type HttpMethod = "GET" | "POST";
export type PortFamily = "flow" | "value";
export type BlockCategory = "flow" | "statement" | "value";

export interface Position {
  x: number;
  y: number;
}

export interface NodeData {
  value?: number;
  name?: string;
  operator?: string;
  left?: number;
  right?: number;
  from?: number;
  to?: number;
  text?: string;
  method?: string;
  url?: string;
  body?: string;
}

export interface GraphNode {
  id: string;
  kind: NodeKind;
  data: NodeData;
  position?: Position;
}

export interface GraphEdge {
  id: string;
  source: string;
  source_port: string;
  target: string;
  target_port: string;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface Program {
  id: string;
  name: string;
  graph: Graph;
  created_at: string;
  updated_at: string;
}

export interface ProgramSummary {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface ValidationIssue {
  block_id?: string;
  code: string;
  message: string;
}

export interface PortSpec {
  name: string;
  label: string;
  family: PortFamily;
  maxConnections: 1 | null;
}

export interface BlockSpec {
  kind: NodeKind;
  label: string;
  category: BlockCategory;
  inputs: readonly PortSpec[];
  outputs: readonly PortSpec[];
  defaultData: () => NodeData;
}

export const MAX_NODES = 100;
export const MAX_NAME_LENGTH = 120;
export const MAX_STRING_LITERAL_BYTES = 16 * 1024;
export const BLOCK_DND_MIME = "application/x-drawflow-block-kind";

export const MATH_OPERATORS: readonly MathOperator[] = ["+", "-", "*", "/"];
export const COMPARE_OPERATORS: readonly CompareOperator[] = ["==", "!=", "<", "<=", ">", ">="];
export const HTTP_METHODS: readonly HttpMethod[] = ["GET", "POST"];

export const BLOCK_KINDS: readonly NodeKind[] = [
  "start",
  "code_block",
  "if_else",
  "for",
  "assign",
  "output",
  "number",
  "string",
  "variable",
  "math",
  "concat",
  "http_request",
];

export const BLOCK_CATALOG: Readonly<Record<NodeKind, BlockSpec>> = {
  start: {
    kind: "start",
    label: "Start",
    category: "flow",
    inputs: [],
    outputs: [{ name: "next", label: "Next", family: "flow", maxConnections: 1 }],
    defaultData: () => ({}),
  },
  code_block: {
    kind: "code_block",
    label: "Code Block",
    category: "flow",
    inputs: [{ name: "in", label: "In", family: "flow", maxConnections: 1 }],
    outputs: [
      { name: "body", label: "Body", family: "flow", maxConnections: 1 },
      { name: "next", label: "Next", family: "flow", maxConnections: 1 },
    ],
    defaultData: () => ({}),
  },
  if_else: {
    kind: "if_else",
    label: "If / Else",
    category: "flow",
    inputs: [
      { name: "in", label: "In", family: "flow", maxConnections: 1 },
      { name: "left", label: "Left", family: "value", maxConnections: 1 },
      { name: "right", label: "Right", family: "value", maxConnections: 1 },
    ],
    outputs: [
      { name: "then", label: "Then", family: "flow", maxConnections: 1 },
      { name: "else", label: "Else", family: "flow", maxConnections: 1 },
      { name: "next", label: "Next", family: "flow", maxConnections: 1 },
    ],
    defaultData: () => ({ operator: "==" }),
  },
  for: {
    kind: "for",
    label: "For",
    category: "flow",
    inputs: [
      { name: "in", label: "In", family: "flow", maxConnections: 1 },
      { name: "from", label: "From", family: "value", maxConnections: 1 },
      { name: "to", label: "To", family: "value", maxConnections: 1 },
    ],
    outputs: [
      { name: "body", label: "Body", family: "flow", maxConnections: 1 },
      { name: "next", label: "Next", family: "flow", maxConnections: 1 },
    ],
    defaultData: () => ({}),
  },
  assign: {
    kind: "assign",
    label: "Assign",
    category: "statement",
    inputs: [
      { name: "in", label: "In", family: "flow", maxConnections: 1 },
      { name: "value", label: "Value", family: "value", maxConnections: 1 },
    ],
    outputs: [{ name: "next", label: "Next", family: "flow", maxConnections: 1 }],
    defaultData: () => ({}),
  },
  output: {
    kind: "output",
    label: "Output",
    category: "statement",
    inputs: [
      { name: "in", label: "In", family: "flow", maxConnections: 1 },
      { name: "value", label: "Value", family: "value", maxConnections: 1 },
    ],
    outputs: [{ name: "next", label: "Next", family: "flow", maxConnections: 1 }],
    defaultData: () => ({}),
  },
  number: {
    kind: "number",
    label: "Number",
    category: "value",
    inputs: [],
    outputs: [{ name: "value", label: "Value", family: "value", maxConnections: null }],
    defaultData: () => ({}),
  },
  variable: {
    kind: "variable",
    label: "Variable",
    category: "value",
    inputs: [],
    outputs: [{ name: "value", label: "Value", family: "value", maxConnections: null }],
    defaultData: () => ({}),
  },
  math: {
    kind: "math",
    label: "Math",
    category: "value",
    inputs: [
      { name: "left", label: "Left", family: "value", maxConnections: 1 },
      { name: "right", label: "Right", family: "value", maxConnections: 1 },
    ],
    outputs: [{ name: "value", label: "Value", family: "value", maxConnections: null }],
    defaultData: () => ({ operator: "+" }),
  },
  string: {
    kind: "string",
    label: "String",
    category: "value",
    inputs: [],
    outputs: [{ name: "value", label: "Value", family: "value", maxConnections: null }],
    defaultData: () => ({ text: "" }),
  },
  concat: {
    kind: "concat",
    label: "Concat",
    category: "value",
    inputs: [
      { name: "left", label: "Left", family: "value", maxConnections: 1 },
      { name: "right", label: "Right", family: "value", maxConnections: 1 },
    ],
    outputs: [{ name: "value", label: "Value", family: "value", maxConnections: null }],
    defaultData: () => ({}),
  },
  http_request: {
    kind: "http_request",
    label: "HTTP Request",
    category: "value",
    inputs: [
      { name: "url", label: "URL", family: "value", maxConnections: 1 },
      { name: "body", label: "Body", family: "value", maxConnections: 1 },
    ],
    outputs: [{ name: "value", label: "Value", family: "value", maxConnections: null }],
    defaultData: () => ({ method: "GET", url: "" }),
  },
};

export function isNodeKind(value: string): value is NodeKind {
  return Object.prototype.hasOwnProperty.call(BLOCK_CATALOG, value);
}

export function createDefaultNode(kind: NodeKind, id: string, position?: Position): GraphNode {
  const node: GraphNode = {
    id,
    kind,
    data: BLOCK_CATALOG[kind].defaultData(),
  };
  if (position) {
    node.position = { x: position.x, y: position.y };
  }
  return node;
}

export function createStarterGraph(): Graph {
  return {
    nodes: [createDefaultNode("start", "start-1", { x: 80, y: 120 })],
    edges: [],
  };
}

export function createEdgeId(
  source: string,
  sourcePort: string,
  target: string,
  targetPort: string,
): string {
  return `${source}:${sourcePort}->${target}:${targetPort}`;
}

export function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return undefined;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return parsed;
}
