import {
  BLOCK_KINDS,
  COMPARE_OPERATORS,
  MATH_OPERATORS,
  MAX_NODES,
  type Graph,
  type GraphEdge,
  type GraphNode,
  type NodeKind,
  type ValidationIssue,
} from "./programModel";

export interface PreviewResult {
  status: "empty" | "valid" | "invalid";
  code: string;
  issues: ValidationIssue[];
}

export type PythonTokenKind =
  "keyword" | "builtin" | "number" | "operator" | "identifier" | "plain";

export interface PythonToken {
  kind: PythonTokenKind;
  text: string;
}

const INDENT_UNIT = "    ";
const MAX_EXPANDED_EXPR_NODES = 1000;
const IDENT_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

const VALID_KINDS = new Set<string>(BLOCK_KINDS);
const VALID_MATH_OPS = new Set<string>(MATH_OPERATORS);
const VALID_COMPARE_OPS = new Set<string>(COMPARE_OPERATORS);

// Mirrors backend/internal/program/validate.go reservedIdentifiers verbatim.
const RESERVED_IDENTIFIERS = new Set<string>([
  "False",
  "None",
  "True",
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "try",
  "while",
  "with",
  "yield",
  // Disallowed builtins & sensitive module names
  "os",
  "subprocess",
  "socket",
  "sys",
  "open",
  "eval",
  "exec",
  "compile",
  "input",
  "breakpoint",
  "getattr",
  "setattr",
  "delattr",
  "globals",
  "locals",
  "vars",
  "dir",
  "type",
  "object",
  "print",
  "range",
  "int",
  "float",
  "bool",
  "exit",
  "quit",
  "builtins",
]);

const PREVIEW_KEYWORDS = new Set<string>(["if", "else", "for", "in", "pass"]);
const PREVIEW_BUILTINS = new Set<string>(["print", "range"]);

type Stmt =
  | { kind: "assign"; name: string; value: Expr }
  | { kind: "output"; value: Expr }
  | { kind: "if_else"; operator: string; left: Expr; right: Expr; then: Stmt[]; else: Stmt[] }
  | { kind: "for"; variable: string; from: Expr; to: Expr; body: Stmt[] };

type Expr =
  | { kind: "number"; value: number }
  | { kind: "variable"; name: string }
  | { kind: "math"; operator: string; left: Expr; right: Expr };

interface IndexedEdge {
  idx: number;
  edge: GraphEdge;
}

function portKey(nodeId: string, port: string): string {
  return `${nodeId}\0${port}`;
}

export function formatPythonNumber(value: number): string {
  if (value === 0) {
    return "0";
  }
  if (Math.trunc(value) === value && Math.abs(value) < 1e15) {
    return String(Math.trunc(value));
  }
  const str = String(value);
  const expMatch = /^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(str);
  if (!expMatch) {
    return str;
  }
  const sign = expMatch[1] ?? "";
  const intPart = expMatch[2] ?? "";
  const fracPart = expMatch[3] ?? "";
  const exponent = Number.parseInt(expMatch[4] ?? "0", 10);
  const digits = intPart + fracPart;
  const decimalPos = intPart.length + exponent;
  if (decimalPos <= 0) {
    return `${sign}0.${"0".repeat(-decimalPos)}${digits}`;
  }
  if (decimalPos >= digits.length) {
    return `${sign}${digits}${"0".repeat(decimalPos - digits.length)}`;
  }
  return `${sign}${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`;
}

export function isValidPythonIdentifier(name: string): boolean {
  if (!IDENT_PATTERN.test(name)) {
    return false;
  }
  if (name.startsWith("__")) {
    return false;
  }
  return !RESERVED_IDENTIFIERS.has(name);
}

function validateStructure(graph: Graph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (graph.nodes.length > MAX_NODES) {
    issues.push({
      code: "max_nodes_exceeded",
      message: `program cannot exceed ${MAX_NODES} nodes (got ${graph.nodes.length})`,
    });
    return issues;
  }

  const seen = new Set<string>();
  for (const node of graph.nodes) {
    if (node.id.trim() === "") {
      issues.push({
        code: "invalid_node_id",
        message: "every block must have a non-empty id",
      });
      continue;
    }
    if (seen.has(node.id)) {
      issues.push({
        block_id: node.id,
        code: "duplicate_node_id",
        message: `duplicate block id "${node.id}"`,
      });
      continue;
    }
    seen.add(node.id);

    if (!VALID_KINDS.has(node.kind)) {
      issues.push({
        block_id: node.id,
        code: "invalid_node_kind",
        message: `unsupported block kind "${node.kind}"`,
      });
    }
  }
  return issues;
}

class GraphValidator {
  private readonly nodes = new Map<string, GraphNode>();
  private readonly out = new Map<string, IndexedEdge[]>();
  private readonly incoming = new Map<string, IndexedEdge[]>();
  private readonly visited = new Set<string>();
  private readonly usedEdges = new Set<number>();
  private exprOps = 0;
  private exprCapped = false;
  readonly issues: ValidationIssue[] = [];

  constructor(private readonly graph: Graph) {
    for (const node of graph.nodes) {
      this.nodes.set(node.id, node);
    }
    for (let i = 0; i < graph.edges.length; i++) {
      const edge = graph.edges[i]!;
      if (!this.nodes.has(edge.source)) {
        this.addIssue(
          edge.source,
          "invalid_edge",
          `edge "${edge.id}" references unknown source block "${edge.source}"`,
        );
        continue;
      }
      if (!this.nodes.has(edge.target)) {
        this.addIssue(
          edge.target,
          "invalid_edge",
          `edge "${edge.id}" references unknown target block "${edge.target}"`,
        );
        continue;
      }
      if (!edge.source_port || !edge.target_port) {
        this.addIssue(
          edge.source,
          "invalid_edge",
          `edge "${edge.id}" must specify source_port and target_port`,
        );
        continue;
      }
      const ie: IndexedEdge = { idx: i, edge };
      const ok = portKey(edge.source, edge.source_port);
      const ik = portKey(edge.target, edge.target_port);
      const outList = this.out.get(ok) ?? [];
      outList.push(ie);
      this.out.set(ok, outList);
      const inList = this.incoming.get(ik) ?? [];
      inList.push(ie);
      this.incoming.set(ik, inList);
    }
  }

  private addIssue(blockId: string, code: string, message: string): void {
    this.issues.push(blockId ? { block_id: blockId, code, message } : { code, message });
  }

  validate(): Stmt[] {
    if (this.issues.length > 0) {
      return [];
    }

    const starts = this.graph.nodes.filter((n) => n.kind === "start");
    if (starts.length === 0) {
      this.addIssue("", "missing_start", "program must have a start block");
      return [];
    }
    if (starts.length > 1) {
      for (const extra of starts.slice(1)) {
        this.addIssue(extra.id, "multiple_start", "program can only have one start block");
      }
      return [];
    }

    const startNode = starts[0]!;
    this.visited.add(startNode.id);

    const stmtStack = new Set<string>();
    const visitedStmts = new Set<string>();
    const firstId = this.singleTarget(startNode.id, "next");
    const stmts = firstId ? this.walkChain(firstId, stmtStack, visitedStmts) : [];

    for (const node of this.graph.nodes) {
      if (!this.visited.has(node.id)) {
        this.addIssue(
          node.id,
          "floating_block",
          "block is not connected to the program entry flow",
        );
      }
    }

    for (let i = 0; i < this.graph.edges.length; i++) {
      if (this.usedEdges.has(i)) {
        continue;
      }
      const edge = this.graph.edges[i]!;
      if (this.visited.has(edge.source) && this.visited.has(edge.target)) {
        this.addIssue(
          edge.source,
          "invalid_connection",
          `edge "${edge.id}" (${edge.source}.${edge.source_port} -> ${edge.target}.${edge.target_port}) uses an invalid or unused port`,
        );
      }
    }

    return stmts;
  }

  private singleTarget(nodeId: string, port: string): string | null {
    const edges = this.out.get(portKey(nodeId, port)) ?? [];
    if (edges.length === 0) {
      return null;
    }
    for (const ie of edges) {
      this.usedEdges.add(ie.idx);
    }
    if (edges.length > 1) {
      this.addIssue(
        nodeId,
        "ambiguous_connection",
        `port "${port}" has multiple outgoing connections`,
      );
      return null;
    }
    const only = edges[0]!.edge;
    if (only.target_port !== "in") {
      this.addIssue(
        nodeId,
        "invalid_connection",
        `statement port "${port}" must connect to target port "in"`,
      );
      return null;
    }
    return only.target;
  }

  private walkChain(startId: string, stmtStack: Set<string>, visitedStmts: Set<string>): Stmt[] {
    const result: Stmt[] = [];
    const pushed: string[] = [];

    try {
      let curr: string | null = startId;
      while (curr !== null && curr !== "") {
        if (stmtStack.has(curr)) {
          this.addIssue(curr, "cycle_detected", "statement flow contains a cycle");
          return result;
        }
        if (visitedStmts.has(curr)) {
          this.addIssue(
            curr,
            "invalid_connection",
            "statement block is entered from multiple control paths",
          );
          return result;
        }

        const node = this.nodes.get(curr)!;
        this.visited.add(curr);
        stmtStack.add(curr);
        pushed.push(curr);
        visitedStmts.add(curr);

        const kind: NodeKind = node.kind;
        switch (kind) {
          case "code_block": {
            const bodyId = this.singleTarget(node.id, "body");
            if (bodyId) {
              result.push(...this.walkChain(bodyId, stmtStack, visitedStmts));
            }
            break;
          }
          case "assign": {
            const name = node.data.name ?? "";
            if (!isValidPythonIdentifier(name)) {
              this.addIssue(
                node.id,
                "invalid_identifier",
                `invalid or reserved variable name "${name}"`,
              );
            }
            const expr = this.resolveInput(node.id, "value", node.data.value, new Set());
            if (expr) {
              result.push({ kind: "assign", name, value: expr });
            }
            break;
          }
          case "if_else": {
            const op = node.data.operator ?? "";
            if (!VALID_COMPARE_OPS.has(op)) {
              this.addIssue(node.id, "invalid_operator", `unsupported comparison operator "${op}"`);
            }
            const left = this.resolveInput(node.id, "left", node.data.left, new Set());
            const right = this.resolveInput(node.id, "right", node.data.right, new Set());
            const thenId = this.singleTarget(node.id, "then");
            const thenStmts = thenId ? this.walkChain(thenId, stmtStack, visitedStmts) : [];
            const elseId = this.singleTarget(node.id, "else");
            const elseStmts = elseId ? this.walkChain(elseId, stmtStack, visitedStmts) : [];
            if (left && right) {
              result.push({
                kind: "if_else",
                operator: op,
                left,
                right,
                then: thenStmts,
                else: elseStmts,
              });
            }
            break;
          }
          case "for": {
            const name = node.data.name ?? "";
            if (!isValidPythonIdentifier(name)) {
              this.addIssue(
                node.id,
                "invalid_identifier",
                `invalid or reserved loop variable name "${name}"`,
              );
            }
            const fromExpr = this.resolveInput(node.id, "from", node.data.from, new Set());
            const toExpr = this.resolveInput(node.id, "to", node.data.to, new Set());
            this.checkIntegerLiteralBound(node.id, "from", fromExpr);
            this.checkIntegerLiteralBound(node.id, "to", toExpr);
            const bodyId = this.singleTarget(node.id, "body");
            const bodyStmts = bodyId ? this.walkChain(bodyId, stmtStack, visitedStmts) : [];
            if (fromExpr && toExpr) {
              result.push({
                kind: "for",
                variable: name,
                from: fromExpr,
                to: toExpr,
                body: bodyStmts,
              });
            }
            break;
          }
          case "output": {
            const expr = this.resolveInput(node.id, "value", node.data.value, new Set());
            if (expr) {
              result.push({ kind: "output", value: expr });
            }
            break;
          }
          default: {
            this.addIssue(
              node.id,
              "invalid_connection",
              `block kind "${node.kind}" cannot appear in statement flow`,
            );
            break;
          }
        }

        curr = this.singleTarget(node.id, "next");
      }
      return result;
    } finally {
      for (const id of pushed) {
        stmtStack.delete(id);
      }
    }
  }

  private resolveInput(
    targetId: string,
    port: string,
    inline: number | undefined,
    exprStack: Set<string>,
  ): Expr | null {
    const edges = this.incoming.get(portKey(targetId, port)) ?? [];
    for (const ie of edges) {
      this.usedEdges.add(ie.idx);
    }
    if (edges.length > 1) {
      this.addIssue(
        targetId,
        "ambiguous_connection",
        `input port "${port}" has multiple incoming connections`,
      );
      return null;
    }
    if (edges.length === 1) {
      const edge = edges[0]!.edge;
      if (edge.source_port !== "value") {
        this.addIssue(
          targetId,
          "invalid_connection",
          `input port "${port}" must connect from source port "value"`,
        );
        return null;
      }
      return this.resolveExprNode(edge.source, exprStack);
    }
    if (inline !== undefined) {
      if (!Number.isFinite(inline)) {
        this.addIssue(targetId, "invalid_number", `input "${port}" must be a finite number`);
        return null;
      }
      return { kind: "number", value: inline };
    }
    this.addIssue(
      targetId,
      "missing_input",
      `required input "${port}" is not connected or provided`,
    );
    return null;
  }

  private resolveExprNode(nodeId: string, exprStack: Set<string>): Expr | null {
    if (exprStack.has(nodeId)) {
      this.addIssue(nodeId, "cycle_detected", "expression connection contains a cycle");
      return null;
    }
    this.exprOps++;
    if (this.exprOps > MAX_EXPANDED_EXPR_NODES) {
      if (!this.exprCapped) {
        this.exprCapped = true;
        this.addIssue(
          nodeId,
          "expression_too_complex",
          `expression expansion exceeds maximum complexity limit (${MAX_EXPANDED_EXPR_NODES})`,
        );
      }
      return null;
    }

    const node = this.nodes.get(nodeId)!;
    this.visited.add(nodeId);
    exprStack.add(nodeId);
    try {
      switch (node.kind) {
        case "number": {
          if (node.data.value === undefined) {
            this.addIssue(node.id, "missing_input", "number block is missing a numeric value");
            return null;
          }
          if (!Number.isFinite(node.data.value)) {
            this.addIssue(node.id, "invalid_number", "number block must contain a finite number");
            return null;
          }
          return { kind: "number", value: node.data.value };
        }
        case "variable": {
          const name = node.data.name ?? "";
          if (!isValidPythonIdentifier(name)) {
            this.addIssue(
              node.id,
              "invalid_identifier",
              `invalid or reserved variable name "${name}"`,
            );
            return null;
          }
          return { kind: "variable", name };
        }
        case "math": {
          const op = node.data.operator ?? "";
          if (!VALID_MATH_OPS.has(op)) {
            this.addIssue(node.id, "invalid_operator", `unsupported math operator "${op}"`);
          }
          const left = this.resolveInput(node.id, "left", node.data.left, exprStack);
          const right = this.resolveInput(node.id, "right", node.data.right, exprStack);
          if (!left || !right || !VALID_MATH_OPS.has(op)) {
            return null;
          }
          return { kind: "math", operator: op, left, right };
        }
        default: {
          this.addIssue(
            node.id,
            "invalid_connection",
            `block kind "${node.kind}" cannot be used as a numeric expression`,
          );
          return null;
        }
      }
    } finally {
      exprStack.delete(nodeId);
    }
  }

  private checkIntegerLiteralBound(blockId: string, port: string, expr: Expr | null): void {
    if (!expr || expr.kind !== "number") {
      return;
    }
    if (Math.trunc(expr.value) !== expr.value) {
      this.addIssue(
        blockId,
        "non_integer_bound",
        `for loop "${port}" literal bound must be an integer`,
      );
    }
  }
}

function emitExpr(expr: Expr, wrapMath: boolean): string {
  switch (expr.kind) {
    case "number":
      return formatPythonNumber(expr.value);
    case "variable":
      return expr.name;
    case "math": {
      const left = emitExpr(expr.left, true);
      const right = emitExpr(expr.right, true);
      const rendered = `${left} ${expr.operator} ${right}`;
      return wrapMath ? `(${rendered})` : rendered;
    }
  }
}

function emitStatements(lines: string[], stmts: Stmt[], depth: number): void {
  const prefix = INDENT_UNIT.repeat(depth);
  for (const stmt of stmts) {
    switch (stmt.kind) {
      case "assign":
        lines.push(`${prefix}${stmt.name} = ${emitExpr(stmt.value, false)}`);
        break;
      case "output":
        lines.push(`${prefix}print(${emitExpr(stmt.value, false)})`);
        break;
      case "if_else":
        lines.push(
          `${prefix}if ${emitExpr(stmt.left, false)} ${stmt.operator} ${emitExpr(stmt.right, false)}:`,
        );
        if (stmt.then.length === 0) {
          lines.push(`${prefix}${INDENT_UNIT}pass`);
        } else {
          emitStatements(lines, stmt.then, depth + 1);
        }
        if (stmt.else.length > 0) {
          lines.push(`${prefix}else:`);
          emitStatements(lines, stmt.else, depth + 1);
        }
        break;
      case "for":
        lines.push(
          `${prefix}for ${stmt.variable} in range(${emitExpr(stmt.from, false)}, ${emitExpr(stmt.to, true)} + 1):`,
        );
        if (stmt.body.length === 0) {
          lines.push(`${prefix}${INDENT_UNIT}pass`);
        } else {
          emitStatements(lines, stmt.body, depth + 1);
        }
        break;
    }
  }
}

export function previewProgram(graph: Graph): PreviewResult {
  const structural = validateStructure(graph);
  if (structural.length > 0) {
    return { status: "invalid", code: "", issues: structural };
  }

  if (graph.nodes.length === 0) {
    if (graph.edges.length > 0) {
      return {
        status: "invalid",
        code: "",
        issues: graph.edges.map((e) => ({
          block_id: e.source,
          code: "invalid_edge",
          message: `edge "${e.id}" references unknown blocks in an empty program`,
        })),
      };
    }
    return { status: "empty", code: "", issues: [] };
  }

  const validator = new GraphValidator(graph);
  const stmts = validator.validate();
  if (validator.issues.length > 0) {
    return { status: "invalid", code: "", issues: validator.issues };
  }
  if (stmts.length === 0) {
    return { status: "empty", code: "", issues: [] };
  }

  const lines: string[] = [];
  emitStatements(lines, stmts, 0);
  return { status: "valid", code: lines.join("\n"), issues: [] };
}

const TOKEN_PATTERN = /([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|==|!=|<=|>=|[+\-*/=<>]|\s+|.)/g;

export function tokenizePythonLine(line: string): PythonToken[] {
  const tokens: PythonToken[] = [];
  for (const match of line.matchAll(TOKEN_PATTERN)) {
    const text = match[0];
    let kind: PythonTokenKind = "plain";
    if (/^[A-Za-z_]/.test(text)) {
      if (PREVIEW_KEYWORDS.has(text)) {
        kind = "keyword";
      } else if (PREVIEW_BUILTINS.has(text)) {
        kind = "builtin";
      } else {
        kind = "identifier";
      }
    } else if (/^\d/.test(text)) {
      kind = "number";
    } else if (/^(==|!=|<=|>=|[+\-*/=<>])$/.test(text)) {
      kind = "operator";
    }
    tokens.push({ kind, text });
  }
  return tokens;
}
