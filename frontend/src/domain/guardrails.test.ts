import { describe, expect, it } from "vitest";
import {
  canAddBlock,
  isValuePortWired,
  listCompatibleTargets,
  nextNonOverlappingPosition,
  validateConnection,
  validateProgramName,
} from "./guardrails";
import { type Graph, MAX_NODES, createDefaultNode, createEdgeId } from "./programModel";

function buildGraph(): Graph {
  return {
    nodes: [
      createDefaultNode("start", "start-1", { x: 80, y: 120 }),
      createDefaultNode("assign", "assign-1", { x: 360, y: 120 }),
      createDefaultNode("output", "output-1", { x: 640, y: 120 }),
      createDefaultNode("number", "num-1", { x: 80, y: 320 }),
      createDefaultNode("math", "math-1", { x: 360, y: 320 }),
      createDefaultNode("math", "math-2", { x: 640, y: 320 }),
    ],
    edges: [],
  };
}

describe("guardrails.canAddBlock", () => {
  it("prevents adding a second Start block interactively while one exists", () => {
    const graph = buildGraph();
    const res = canAddBlock(graph, "start");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("duplicate_start");
    }

    const withoutStart: Graph = {
      nodes: graph.nodes.filter((n) => n.kind !== "start"),
      edges: [],
    };
    expect(canAddBlock(withoutStart, "start")).toEqual({ ok: true });
  });

  it("allows up to 100 blocks and rejects the 101st block", () => {
    const nodes = Array.from({ length: MAX_NODES - 1 }, (_, i) =>
      createDefaultNode("number", `n-${i + 1}`, { x: i * 10, y: 0 }),
    );
    expect(canAddBlock({ nodes, edges: [] }, "number")).toEqual({ ok: true });

    const fullNodes = [...nodes, createDefaultNode("number", "n-100", { x: 0, y: 100 })];
    const res = canAddBlock({ nodes: fullNodes, edges: [] }, "number");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("max_nodes_exceeded");
    }
  });
});

describe("guardrails.validateConnection", () => {
  it("accepts compatible flow and value connections and allows expression value fan-out", () => {
    const graph = buildGraph();
    expect(
      validateConnection(graph, {
        source: "start-1",
        source_port: "next",
        target: "assign-1",
        target_port: "in",
      }),
    ).toEqual({ ok: true });

    graph.edges.push({
      id: createEdgeId("num-1", "value", "math-1", "left"),
      source: "num-1",
      source_port: "value",
      target: "math-1",
      target_port: "left",
    });

    // Fan-out from same Number output to another value input is allowed
    expect(
      validateConnection(graph, {
        source: "num-1",
        source_port: "value",
        target: "math-1",
        target_port: "right",
      }),
    ).toEqual({ ok: true });

    expect(isValuePortWired(graph, "math-1", "left")).toBe(true);
    expect(isValuePortWired(graph, "math-1", "right")).toBe(false);
  });

  it("rejects self-loops, unknown nodes/ports, and flow<->value mismatches", () => {
    const graph = buildGraph();

    expect(
      validateConnection(graph, {
        source: "math-1",
        source_port: "value",
        target: "math-1",
        target_port: "left",
      }),
    ).toMatchObject({ ok: false, code: "self_loop" });

    expect(
      validateConnection(graph, {
        source: "missing",
        source_port: "next",
        target: "assign-1",
        target_port: "in",
      }),
    ).toMatchObject({ ok: false, code: "unknown_node" });

    expect(
      validateConnection(graph, {
        source: "start-1",
        source_port: "bogus",
        target: "assign-1",
        target_port: "in",
      }),
    ).toMatchObject({ ok: false, code: "unknown_port" });

    expect(
      validateConnection(graph, {
        source: "start-1",
        source_port: "next",
        target: "assign-1",
        target_port: "value",
      }),
    ).toMatchObject({ ok: false, code: "incompatible_ports" });

    expect(
      validateConnection(graph, {
        source: "num-1",
        source_port: "value",
        target: "assign-1",
        target_port: "in",
      }),
    ).toMatchObject({ ok: false, code: "incompatible_ports" });
  });

  it("rejects occupied single-slot output/input ports and duplicate edges", () => {
    const graph = buildGraph();
    graph.edges.push(
      {
        id: createEdgeId("start-1", "next", "assign-1", "in"),
        source: "start-1",
        source_port: "next",
        target: "assign-1",
        target_port: "in",
      },
      {
        id: createEdgeId("num-1", "value", "assign-1", "value"),
        source: "num-1",
        source_port: "value",
        target: "assign-1",
        target_port: "value",
      },
    );

    // Duplicate exact edge
    expect(
      validateConnection(graph, {
        source: "num-1",
        source_port: "value",
        target: "assign-1",
        target_port: "value",
      }),
    ).toMatchObject({ ok: false, code: "duplicate_edge" });

    // Second outgoing wire from flow output start-1.next
    expect(
      validateConnection(graph, {
        source: "start-1",
        source_port: "next",
        target: "output-1",
        target_port: "in",
      }),
    ).toMatchObject({ ok: false, code: "port_occupied" });

    // Second incoming wire to value input assign-1.value
    expect(
      validateConnection(graph, {
        source: "math-1",
        source_port: "value",
        target: "assign-1",
        target_port: "value",
      }),
    ).toMatchObject({ ok: false, code: "port_occupied" });
  });

  it("rejects direct and indirect cycles in both statement flow and expression graphs", () => {
    const graph = buildGraph();
    graph.edges.push(
      {
        id: createEdgeId("assign-1", "next", "output-1", "in"),
        source: "assign-1",
        source_port: "next",
        target: "output-1",
        target_port: "in",
      },
      {
        id: createEdgeId("math-1", "value", "math-2", "left"),
        source: "math-1",
        source_port: "value",
        target: "math-2",
        target_port: "left",
      },
    );

    // Statement cycle: output-1.next -> assign-1.in
    expect(
      validateConnection(graph, {
        source: "output-1",
        source_port: "next",
        target: "assign-1",
        target_port: "in",
      }),
    ).toMatchObject({ ok: false, code: "cycle_detected" });

    // Expression cycle: math-2.value -> math-1.left
    expect(
      validateConnection(graph, {
        source: "math-2",
        source_port: "value",
        target: "math-1",
        target_port: "left",
      }),
    ).toMatchObject({ ok: false, code: "cycle_detected" });
  });

  it("lists only compatible targets for keyboard port wiring", () => {
    const graph = buildGraph();
    const flowTargets = listCompatibleTargets(graph, "start-1", "next");
    expect(flowTargets.map((t) => `${t.targetId}:${t.targetPort}`)).toEqual([
      "assign-1:in",
      "output-1:in",
    ]);

    const valueTargets = listCompatibleTargets(graph, "num-1", "value");
    expect(valueTargets.map((t) => `${t.targetId}:${t.targetPort}`)).toEqual([
      "assign-1:value",
      "output-1:value",
      "math-1:left",
      "math-1:right",
      "math-2:left",
      "math-2:right",
    ]);
  });
});

describe("guardrails.validateProgramName & layout", () => {
  it("trims names, rejects blank or > 120 code points, and accepts exact 120 chars", () => {
    expect(validateProgramName("   ")).toMatchObject({ ok: false });
    expect(validateProgramName("  Sum Demo  ")).toEqual({ ok: true, trimmed: "Sum Demo" });

    const exact120 = "a".repeat(120);
    expect(validateProgramName(exact120)).toEqual({ ok: true, trimmed: exact120 });

    const tooLong = "a".repeat(121);
    expect(validateProgramName(tooLong)).toMatchObject({ ok: false });

    // Emoji counts as 1 code point matching Go utf8.RuneCountInString
    const exact120Emoji = "🚀".repeat(120);
    expect(validateProgramName(exact120Emoji)).toEqual({ ok: true, trimmed: exact120Emoji });
  });

  it("picks a non-overlapping position for newly added blocks", () => {
    const graph = buildGraph();
    const pos = nextNonOverlappingPosition(graph);
    for (const node of graph.nodes) {
      const dx = Math.abs((node.position?.x ?? 0) - pos.x);
      const dy = Math.abs((node.position?.y ?? 0) - pos.y);
      expect(dx >= 40 || dy >= 40).toBe(true);
    }
  });
});
