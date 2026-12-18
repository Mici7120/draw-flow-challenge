import { describe, expect, it } from "vitest";
import type { Graph } from "./programModel";
import {
  formatPythonNumber,
  isValidPythonIdentifier,
  previewProgram,
  tokenizePythonLine,
} from "./pythonPreview";

describe("pythonPreview (T001)", () => {
  it("formats numbers identically to Go codegen formatNumber", () => {
    expect(formatPythonNumber(0)).toBe("0");
    expect(formatPythonNumber(-0)).toBe("0");
    expect(formatPythonNumber(5)).toBe("5");
    expect(formatPythonNumber(-42)).toBe("-42");
    expect(formatPythonNumber(2.5)).toBe("2.5");
    expect(formatPythonNumber(-3.25)).toBe("-3.25");
    expect(formatPythonNumber(1000000000000)).toBe("1000000000000");
    expect(formatPythonNumber(1e-7)).toBe("0.0000001");
    expect(formatPythonNumber(-1.25e-7)).toBe("-0.000000125");
    expect(formatPythonNumber(1e21)).toBe("1000000000000000000000");
  });

  it("validates Python identifiers matching Go backend reservedIdentifiers and dunder rule", () => {
    expect(isValidPythonIdentifier("x")).toBe(true);
    expect(isValidPythonIdentifier("_tmp_1")).toBe(true);
    expect(isValidPythonIdentifier("total")).toBe(true);
    expect(isValidPythonIdentifier("")).toBe(false);
    expect(isValidPythonIdentifier("1abc")).toBe(false);
    expect(isValidPythonIdentifier("a-b")).toBe(false);
    expect(isValidPythonIdentifier("__name")).toBe(false);
    expect(isValidPythonIdentifier("for")).toBe(false);
    expect(isValidPythonIdentifier("True")).toBe(false);
    expect(isValidPythonIdentifier("print")).toBe(false);
    expect(isValidPythonIdentifier("builtins")).toBe(false);
    expect(isValidPythonIdentifier("os")).toBe(false);
    expect(isValidPythonIdentifier("eval")).toBe(false);
  });

  it("returns empty status for zero nodes or Start-only program (AC-1, AC-6)", () => {
    expect(previewProgram({ nodes: [], edges: [] })).toEqual({
      status: "empty",
      code: "",
      issues: [],
    });
    expect(
      previewProgram({
        nodes: [{ id: "start-1", kind: "start", data: {} }],
        edges: [],
      }),
    ).toEqual({
      status: "empty",
      code: "",
      issues: [],
    });
  });

  it("translates Sum Demo (x = 2 + 3; print(x)) and assignment-only (total = 4 * 5) verbatim (AC-2)", () => {
    const sumDemo: Graph = {
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "n2", kind: "number", data: { value: 2 } },
        { id: "n3", kind: "number", data: { value: 3 } },
        { id: "m", kind: "math", data: { operator: "+" } },
        { id: "a", kind: "assign", data: { name: "x" } },
        { id: "vx", kind: "variable", data: { name: "x" } },
        { id: "o", kind: "output", data: {} },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" },
        { id: "e2", source: "n2", source_port: "value", target: "m", target_port: "left" },
        { id: "e3", source: "n3", source_port: "value", target: "m", target_port: "right" },
        { id: "e4", source: "m", source_port: "value", target: "a", target_port: "value" },
        { id: "e5", source: "a", source_port: "next", target: "o", target_port: "in" },
        { id: "e6", source: "vx", source_port: "value", target: "o", target_port: "value" },
      ],
    };
    expect(previewProgram(sumDemo)).toEqual({
      status: "valid",
      code: "x = 2 + 3\nprint(x)",
      issues: [],
    });

    const assignOnly: Graph = {
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "m", kind: "math", data: { operator: "*", left: 4, right: 5 } },
        { id: "a", kind: "assign", data: { name: "total" } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" },
        { id: "e2", source: "m", source_port: "value", target: "a", target_port: "value" },
      ],
    };
    expect(previewProgram(assignOnly)).toEqual({
      status: "valid",
      code: "total = 4 * 5",
      issues: [],
    });
  });

  it("translates nested code_block, if_else, inclusive for with parenthesized math bounds, and pass bodies verbatim (AC-2)", () => {
    const graph: Graph = {
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "cb", kind: "code_block", data: {} },
        { id: "init", kind: "assign", data: { name: "total", value: 0 } },
        { id: "loop", kind: "for", data: { name: "i", from: 1 } },
        { id: "toMath", kind: "math", data: { operator: "+", right: 1 } },
        { id: "vn", kind: "variable", data: { name: "n" } },
        { id: "cond", kind: "if_else", data: { operator: ">=", right: 2 } },
        { id: "vi", kind: "variable", data: { name: "i" } },
        { id: "acc", kind: "assign", data: { name: "total" } },
        { id: "add", kind: "math", data: { operator: "+" } },
        { id: "vt", kind: "variable", data: { name: "total" } },
        { id: "vi2", kind: "variable", data: { name: "i" } },
        { id: "emptyIf", kind: "if_else", data: { operator: "==", left: 1, right: 2 } },
        { id: "emptyFor", kind: "for", data: { name: "j", from: 5, to: 2 } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "cb", target_port: "in" },
        { id: "e2", source: "cb", source_port: "body", target: "init", target_port: "in" },
        { id: "e3", source: "cb", source_port: "next", target: "loop", target_port: "in" },
        { id: "e4", source: "vn", source_port: "value", target: "toMath", target_port: "left" },
        { id: "e5", source: "toMath", source_port: "value", target: "loop", target_port: "to" },
        { id: "e6", source: "loop", source_port: "body", target: "cond", target_port: "in" },
        { id: "e7", source: "vi", source_port: "value", target: "cond", target_port: "left" },
        { id: "e8", source: "cond", source_port: "then", target: "acc", target_port: "in" },
        { id: "e9", source: "vt", source_port: "value", target: "add", target_port: "left" },
        { id: "e10", source: "vi2", source_port: "value", target: "add", target_port: "right" },
        { id: "e11", source: "add", source_port: "value", target: "acc", target_port: "value" },
        { id: "e12", source: "loop", source_port: "next", target: "emptyIf", target_port: "in" },
        {
          id: "e13",
          source: "emptyIf",
          source_port: "next",
          target: "emptyFor",
          target_port: "in",
        },
      ],
    };

    const res = previewProgram(graph);
    expect(res.status).toBe("valid");
    expect(res.code).toBe(
      [
        "total = 0",
        "for i in range(1, (n + 1) + 1):",
        "    if i >= 2:",
        "        total = total + i",
        "if 1 == 2:",
        "    pass",
        "for j in range(5, 2 + 1):",
        "    pass",
      ].join("\n"),
    );
  });

  it("wraps nested math expressions identically to Go emitExpr", () => {
    const graph: Graph = {
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "l", kind: "math", data: { operator: "+", left: 2, right: 3 } },
        { id: "r", kind: "math", data: { operator: "-", left: 4, right: 1 } },
        { id: "mul", kind: "math", data: { operator: "*" } },
        { id: "o", kind: "output", data: {} },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "o", target_port: "in" },
        { id: "e2", source: "l", source_port: "value", target: "mul", target_port: "left" },
        { id: "e3", source: "r", source_port: "value", target: "mul", target_port: "right" },
        { id: "e4", source: "mul", source_port: "value", target: "o", target_port: "value" },
      ],
    };
    expect(previewProgram(graph).code).toBe("print((2 + 3) * (4 - 1))");
  });

  it("reports validation issues with block_id for invalid drafts (AC-4)", () => {
    // Missing input & floating block
    const missingAndFloating: Graph = {
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "a", kind: "assign", data: { name: "print" } },
        { id: "float-1", kind: "output", data: { value: 1 } },
      ],
      edges: [{ id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" }],
    };
    const r1 = previewProgram(missingAndFloating);
    expect(r1.status).toBe("invalid");
    expect(r1.code).toBe("");
    expect(r1.issues.some((i) => i.block_id === "a" && i.code === "invalid_identifier")).toBe(true);
    expect(r1.issues.some((i) => i.block_id === "a" && i.code === "missing_input")).toBe(true);
    expect(r1.issues.some((i) => i.block_id === "float-1" && i.code === "floating_block")).toBe(
      true,
    );

    // Non-integer literal for bound
    const nonIntFor: Graph = {
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "f", kind: "for", data: { name: "i", from: 1.5, to: 4 } },
      ],
      edges: [{ id: "e1", source: "s", source_port: "next", target: "f", target_port: "in" }],
    };
    const r2 = previewProgram(nonIntFor);
    expect(r2.status).toBe("invalid");
    expect(r2.issues.some((i) => i.block_id === "f" && i.code === "non_integer_bound")).toBe(true);

    // Expression cycle
    const exprCycle: Graph = {
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "m1", kind: "math", data: { operator: "+", right: 1 } },
        { id: "m2", kind: "math", data: { operator: "+", right: 1 } },
        { id: "o", kind: "output", data: {} },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "o", target_port: "in" },
        { id: "e2", source: "m1", source_port: "value", target: "o", target_port: "value" },
        { id: "e3", source: "m2", source_port: "value", target: "m1", target_port: "left" },
        { id: "e4", source: "m1", source_port: "value", target: "m2", target_port: "left" },
      ],
    };
    const r3 = previewProgram(exprCycle);
    expect(r3.status).toBe("invalid");
    expect(r3.issues.some((i) => i.code === "cycle_detected")).toBe(true);

    // > 100 nodes
    const tooMany: Graph = {
      nodes: Array.from({ length: 101 }, (_, idx) => ({
        id: `n-${idx}`,
        kind: idx === 0 ? ("start" as const) : ("assign" as const),
        data: idx === 0 ? {} : { name: `v${idx}`, value: idx },
      })),
      edges: [],
    };
    const r4 = previewProgram(tooMany);
    expect(r4.status).toBe("invalid");
    expect(r4.issues[0]?.code).toBe("max_nodes_exceeded");
  });

  it("rejects statement cycles, multiple starts, missing start, and diamond-DAG complexity cap", () => {
    // Missing start
    expect(
      previewProgram({
        nodes: [{ id: "a", kind: "assign", data: { name: "x", value: 1 } }],
        edges: [],
      }).issues[0]?.code,
    ).toBe("missing_start");

    // Multiple starts
    const multiStart = previewProgram({
      nodes: [
        { id: "s1", kind: "start", data: {} },
        { id: "s2", kind: "start", data: {} },
      ],
      edges: [],
    });
    expect(multiStart.issues.some((i) => i.block_id === "s2" && i.code === "multiple_start")).toBe(
      true,
    );

    // Statement cycle
    const stmtCycle = previewProgram({
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "a", kind: "assign", data: { name: "x", value: 1 } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" },
        { id: "e2", source: "a", source_port: "next", target: "a", target_port: "in" },
      ],
    });
    expect(stmtCycle.issues.some((i) => i.code === "cycle_detected")).toBe(true);

    // Diamond expression DAG exceeding maxExpandedExprNodes (1000)
    const nodes: Graph["nodes"] = [
      { id: "s", kind: "start", data: {} },
      { id: "base", kind: "number", data: { value: 1 } },
    ];
    const edges: Graph["edges"] = [];
    let prev = "base";
    for (let i = 0; i < 12; i++) {
      const id = `m-${i}`;
      nodes.push({ id, kind: "math", data: { operator: "+" } });
      edges.push({
        id: `el-${i}`,
        source: prev,
        source_port: "value",
        target: id,
        target_port: "left",
      });
      edges.push({
        id: `er-${i}`,
        source: prev,
        source_port: "value",
        target: id,
        target_port: "right",
      });
      prev = id;
    }
    nodes.push({ id: "out", kind: "output", data: {} });
    edges.push({ id: "es", source: "s", source_port: "next", target: "out", target_port: "in" });
    edges.push({
      id: "eo",
      source: prev,
      source_port: "value",
      target: "out",
      target_port: "value",
    });
    const diamond = previewProgram({ nodes, edges });
    expect(diamond.status).toBe("invalid");
    expect(diamond.issues.some((i) => i.code === "expression_too_complex")).toBe(true);
  });

  it("translates a 100-node program in <= 150 ms (AC-2)", () => {
    const nodes: Graph["nodes"] = [{ id: "s", kind: "start", data: {} }];
    const edges: Graph["edges"] = [];
    let prev = "s";
    for (let i = 1; i < 100; i++) {
      const id = `a-${i}`;
      nodes.push({ id, kind: "assign", data: { name: `v${i}`, value: i } });
      edges.push({
        id: `e-${i}`,
        source: prev,
        source_port: "next",
        target: id,
        target_port: "in",
      });
      prev = id;
    }
    const start = performance.now();
    const res = previewProgram({ nodes, edges });
    const elapsed = performance.now() - start;
    expect(res.status).toBe("valid");
    expect(res.code.split("\n")).toHaveLength(99);
    expect(elapsed).toBeLessThanOrEqual(150);
  });

  it("tokenizes Python lines into semantic WCAG syntax tokens", () => {
    const tokens = tokenizePythonLine("    for i in range(1, 10 + 1):");
    expect(tokens.some((t) => t.kind === "keyword" && t.text === "for")).toBe(true);
    expect(tokens.some((t) => t.kind === "keyword" && t.text === "in")).toBe(true);
    expect(tokens.some((t) => t.kind === "builtin" && t.text === "range")).toBe(true);
    expect(tokens.some((t) => t.kind === "number" && t.text === "10")).toBe(true);
    expect(tokens.some((t) => t.kind === "operator" && t.text === "+")).toBe(true);
    expect(tokens.some((t) => t.kind === "identifier" && t.text === "i")).toBe(true);
    expect(tokens.map((t) => t.text).join("")).toBe("    for i in range(1, 10 + 1):");
  });

  it("covers else branch, invalid edges, duplicate IDs, non-finite numbers, invalid operators, and unused/ambiguous connections", () => {
    // if-else with non-empty else branch
    const withElse = previewProgram({
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "c", kind: "if_else", data: { operator: "<", left: 1, right: 2 } },
        { id: "t", kind: "output", data: { value: 1 } },
        { id: "f", kind: "output", data: { value: 0 } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "c", target_port: "in" },
        { id: "e2", source: "c", source_port: "then", target: "t", target_port: "in" },
        { id: "e3", source: "c", source_port: "else", target: "f", target_port: "in" },
      ],
    });
    expect(withElse.status).toBe("valid");
    expect(withElse.code).toBe("if 1 < 2:\n    print(1)\nelse:\n    print(0)");

    // Empty program with dangling edge
    expect(
      previewProgram({
        nodes: [],
        edges: [{ id: "e1", source: "a", source_port: "next", target: "b", target_port: "in" }],
      }).issues[0]?.code,
    ).toBe("invalid_edge");

    // Duplicate IDs & blank ID & unsupported kind
    const badStruct = previewProgram({
      nodes: [
        { id: "", kind: "start", data: {} },
        { id: "dup", kind: "start", data: {} },
        { id: "dup", kind: "assign", data: {} },
        { id: "bad", kind: "bogus" as never, data: {} },
      ],
      edges: [],
    });
    expect(badStruct.issues.map((i) => i.code)).toEqual([
      "invalid_node_id",
      "duplicate_node_id",
      "invalid_node_kind",
    ]);

    // Unknown edge endpoints & missing port names
    const badEdges = previewProgram({
      nodes: [{ id: "s", kind: "start", data: {} }],
      edges: [
        { id: "e1", source: "missing", source_port: "next", target: "s", target_port: "in" },
        { id: "e2", source: "s", source_port: "next", target: "missing", target_port: "in" },
        { id: "e3", source: "s", source_port: "", target: "s", target_port: "in" },
      ],
    });
    expect(badEdges.issues).toHaveLength(3);
    expect(badEdges.issues.every((i) => i.code === "invalid_edge")).toBe(true);

    // Non-finite inline number, missing number value, invalid variable, invalid math/compare ops
    const badInputs = previewProgram({
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "nEmpty", kind: "number", data: {} },
        { id: "nInf", kind: "number", data: { value: Number.POSITIVE_INFINITY } },
        { id: "vBad", kind: "variable", data: { name: "def" } },
        { id: "mBad", kind: "math", data: { operator: "%" } },
        { id: "cBad", kind: "if_else", data: { operator: "===", left: Number.NaN, right: 1 } },
        { id: "o1", kind: "output", data: {} },
        { id: "o2", kind: "output", data: {} },
        { id: "o3", kind: "output", data: {} },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "cBad", target_port: "in" },
        { id: "e2", source: "cBad", source_port: "next", target: "o1", target_port: "in" },
        { id: "e3", source: "nEmpty", source_port: "value", target: "o1", target_port: "value" },
        { id: "e4", source: "o1", source_port: "next", target: "o2", target_port: "in" },
        { id: "e5", source: "nInf", source_port: "value", target: "o2", target_port: "value" },
        { id: "e6", source: "o2", source_port: "next", target: "o3", target_port: "in" },
        { id: "e7", source: "mBad", source_port: "value", target: "o3", target_port: "value" },
        { id: "e8", source: "vBad", source_port: "value", target: "mBad", target_port: "left" },
      ],
    });
    expect(badInputs.status).toBe("invalid");
    const codes = new Set(badInputs.issues.map((i) => i.code));
    expect(codes.has("invalid_operator")).toBe(true);
    expect(codes.has("invalid_number")).toBe(true);
    expect(codes.has("missing_input")).toBe(true);
    expect(codes.has("invalid_identifier")).toBe(true);

    // Ambiguous outgoing connection
    const ambiguousWire = previewProgram({
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "a", kind: "assign", data: { name: "x", value: 1 } },
        { id: "o", kind: "output", data: { value: 2 } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" },
        { id: "e2", source: "s", source_port: "next", target: "o", target_port: "in" },
      ],
    });
    expect(ambiguousWire.status).toBe("invalid");
    expect(ambiguousWire.issues.some((i) => i.code === "ambiguous_connection")).toBe(true);

    // Unused/wrong-port edge between two visited blocks
    const unusedWire = previewProgram({
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "a", kind: "assign", data: { name: "x", value: 1 } },
        { id: "o", kind: "output", data: { value: 2 } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" },
        { id: "e2", source: "a", source_port: "next", target: "o", target_port: "in" },
        { id: "e3", source: "s", source_port: "bogus", target: "o", target_port: "extra" },
      ],
    });
    expect(unusedWire.status).toBe("invalid");
    expect(unusedWire.issues.some((i) => i.code === "invalid_connection")).toBe(true);
  });
});
