import { describe, expect, it } from "vitest";
import {
  BLOCK_CATALOG,
  BLOCK_DND_MIME,
  BLOCK_KINDS,
  COMPARE_OPERATORS,
  MATH_OPERATORS,
  MAX_NAME_LENGTH,
  MAX_NODES,
  createDefaultNode,
  createEdgeId,
  createStarterGraph,
  parseOptionalNumber,
} from "./programModel";

describe("programModel", () => {
  it("defines all 12 canonical block kinds matching Sub-specs 1 and 4", () => {
    expect(BLOCK_KINDS).toEqual([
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
    ]);
    expect(Object.keys(BLOCK_CATALOG)).toHaveLength(12);
    expect(MAX_NODES).toBe(100);
    expect(MAX_NAME_LENGTH).toBe(120);
    expect(BLOCK_DND_MIME).toBe("application/x-drawflow-block-kind");
    expect(MATH_OPERATORS).toEqual(["+", "-", "*", "/"]);
    expect(COMPARE_OPERATORS).toEqual(["==", "!=", "<", "<=", ">", ">="]);
  });

  it("assigns exact semantic ports and multiplicity rules per block kind", () => {
    expect(BLOCK_CATALOG.start.inputs).toEqual([]);
    expect(BLOCK_CATALOG.start.outputs.map((p) => [p.name, p.family, p.maxConnections])).toEqual([
      ["next", "flow", 1],
    ]);

    expect(BLOCK_CATALOG.code_block.inputs.map((p) => p.name)).toEqual(["in"]);
    expect(BLOCK_CATALOG.code_block.outputs.map((p) => p.name)).toEqual(["body", "next"]);

    expect(BLOCK_CATALOG.number.outputs.map((p) => [p.name, p.family, p.maxConnections])).toEqual([
      ["value", "value", null],
    ]);
    expect(BLOCK_CATALOG.variable.outputs.map((p) => [p.name, p.family, p.maxConnections])).toEqual(
      [["value", "value", null]],
    );

    expect(BLOCK_CATALOG.math.inputs.map((p) => [p.name, p.family, p.maxConnections])).toEqual([
      ["left", "value", 1],
      ["right", "value", 1],
    ]);
    expect(BLOCK_CATALOG.math.outputs.map((p) => [p.name, p.family, p.maxConnections])).toEqual([
      ["value", "value", null],
    ]);

    expect(BLOCK_CATALOG.assign.inputs.map((p) => [p.name, p.family])).toEqual([
      ["in", "flow"],
      ["value", "value"],
    ]);
    expect(BLOCK_CATALOG.assign.outputs.map((p) => [p.name, p.family])).toEqual([["next", "flow"]]);

    expect(BLOCK_CATALOG.if_else.inputs.map((p) => [p.name, p.family])).toEqual([
      ["in", "flow"],
      ["left", "value"],
      ["right", "value"],
    ]);
    expect(BLOCK_CATALOG.if_else.outputs.map((p) => [p.name, p.family])).toEqual([
      ["then", "flow"],
      ["else", "flow"],
      ["next", "flow"],
    ]);

    expect(BLOCK_CATALOG.for.inputs.map((p) => [p.name, p.family])).toEqual([
      ["in", "flow"],
      ["from", "value"],
      ["to", "value"],
    ]);
    expect(BLOCK_CATALOG.for.outputs.map((p) => [p.name, p.family])).toEqual([
      ["body", "flow"],
      ["next", "flow"],
    ]);

    expect(BLOCK_CATALOG.output.inputs.map((p) => [p.name, p.family])).toEqual([
      ["in", "flow"],
      ["value", "value"],
    ]);
    expect(BLOCK_CATALOG.output.outputs.map((p) => [p.name, p.family])).toEqual([["next", "flow"]]);
  });

  it("initializes operator defaults for math and if_else and empty data for other kinds", () => {
    expect(createDefaultNode("math", "m1").data).toEqual({ operator: "+" });
    expect(createDefaultNode("if_else", "i1").data).toEqual({ operator: "==" });
    expect(createDefaultNode("assign", "a1").data).toEqual({});
    expect(createDefaultNode("number", "n1", { x: 10, y: 20 })).toEqual({
      id: "n1",
      kind: "number",
      data: {},
      position: { x: 10, y: 20 },
    });
  });

  it("creates starter graph with one Start block at (80, 120) and deterministic edge ids", () => {
    const g = createStarterGraph();
    expect(g).toEqual({
      nodes: [{ id: "start-1", kind: "start", data: {}, position: { x: 80, y: 120 } }],
      edges: [],
    });
    expect(createEdgeId("start-1", "next", "assign-1", "in")).toBe("start-1:next->assign-1:in");
  });

  it("parses optional numeric inputs without ever returning NaN or Infinity", () => {
    expect(parseOptionalNumber("")).toBeUndefined();
    expect(parseOptionalNumber("   ")).toBeUndefined();
    expect(parseOptionalNumber("abc")).toBeUndefined();
    expect(parseOptionalNumber("Infinity")).toBeUndefined();
    expect(parseOptionalNumber("0")).toBe(0);
    expect(parseOptionalNumber("-3.5")).toBe(-3.5);
    expect(parseOptionalNumber(" 42 ")).toBe(42);
  });
});
