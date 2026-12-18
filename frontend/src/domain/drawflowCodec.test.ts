import Drawflow from "drawflow";
import { describe, expect, it } from "vitest";
import {
  drawflowSlotToPort,
  drawflowToGraph,
  graphToDrawflow,
  portToDrawflowSlot,
} from "./drawflowCodec";
import { BLOCK_KINDS, type Graph, createDefaultNode } from "./programModel";

describe("drawflowCodec port mapping", () => {
  it("maps semantic port names <-> DrawFlow positional slots losslessly across all 9 block kinds", () => {
    expect(portToDrawflowSlot("start", "out", "next")).toBe("output_1");
    expect(drawflowSlotToPort("start", "out", "output_1")).toBe("next");

    expect(portToDrawflowSlot("if_else", "in", "in")).toBe("input_1");
    expect(portToDrawflowSlot("if_else", "in", "left")).toBe("input_2");
    expect(portToDrawflowSlot("if_else", "in", "right")).toBe("input_3");
    expect(portToDrawflowSlot("if_else", "out", "then")).toBe("output_1");
    expect(portToDrawflowSlot("if_else", "out", "else")).toBe("output_2");
    expect(portToDrawflowSlot("if_else", "out", "next")).toBe("output_3");

    expect(drawflowSlotToPort("if_else", "out", "output_2")).toBe("else");
    expect(drawflowSlotToPort("for", "in", "from")).toBeNull();
    expect(portToDrawflowSlot("for", "in", "from")).toBe("input_2");
    expect(portToDrawflowSlot("for", "in", "to")).toBe("input_3");
    expect(portToDrawflowSlot("start", "in", "in")).toBeNull();
    expect(drawflowSlotToPort("start", "out", "output_99")).toBeNull();
  });
});

describe("drawflowCodec bidirectional conversion", () => {
  it("round-trips the reference Sum Demo (x = 2 + 3; print(x)) including custom edge IDs and real Drawflow import/export", () => {
    const graph: Graph = {
      nodes: [
        { id: "n-start", kind: "start", data: {}, position: { x: 80, y: 120 } },
        { id: "n-two", kind: "number", data: { value: 2 }, position: { x: 80, y: 280 } },
        { id: "n-three", kind: "number", data: { value: 3 }, position: { x: 80, y: 400 } },
        {
          id: "n-add",
          kind: "math",
          data: { operator: "+", left: 99 },
          position: { x: 320, y: 340 },
        },
        {
          id: "n-assign",
          kind: "assign",
          data: { name: "x", value: 0 },
          position: { x: 360, y: 120 },
        },
        { id: "n-var", kind: "variable", data: { name: "x" }, position: { x: 520, y: 300 } },
        { id: "n-out", kind: "output", data: {}, position: { x: 680, y: 120 } },
      ],
      edges: [
        {
          id: "custom-e1",
          source: "n-start",
          source_port: "next",
          target: "n-assign",
          target_port: "in",
        },
        {
          id: "custom-e2",
          source: "n-assign",
          source_port: "next",
          target: "n-out",
          target_port: "in",
        },
        {
          id: "custom-e3",
          source: "n-two",
          source_port: "value",
          target: "n-add",
          target_port: "left",
        },
        {
          id: "custom-e4",
          source: "n-three",
          source_port: "value",
          target: "n-add",
          target_port: "right",
        },
        {
          id: "custom-e5",
          source: "n-add",
          source_port: "value",
          target: "n-assign",
          target_port: "value",
        },
        {
          id: "custom-e6",
          source: "n-var",
          source_port: "value",
          target: "n-out",
          target_port: "value",
        },
      ],
    };

    const { exportData, canonicalToDfId, dfToCanonicalId } = graphToDrawflow(graph);
    expect(Object.keys(canonicalToDfId)).toHaveLength(7);
    expect(dfToCanonicalId[canonicalToDfId["n-start"]!]).toBe("n-start");

    // Direct codec round-trip preserves exact IDs, positions, inline fallbacks, and custom edge IDs
    const roundTripped = drawflowToGraph(exportData);
    expect(roundTripped).toEqual(graph);

    // Real jerosoler/Drawflow import -> export -> drawflowToGraph round-trip
    const el = document.createElement("div");
    document.body.appendChild(el);
    const editor = new Drawflow(el);
    editor.start();
    editor.import(exportData as unknown as Parameters<Drawflow["import"]>[0]);
    const fromRealDrawflow = drawflowToGraph(
      editor.export() as unknown as Parameters<typeof drawflowToGraph>[0],
    );
    el.remove();
    expect(fromRealDrawflow).toEqual(graph);
  });

  it("round-trips all 9 block kinds, nested control flow, expression fan-out, and incomplete drafts", () => {
    const graph: Graph = {
      nodes: BLOCK_KINDS.map((kind, i) => ({
        ...createDefaultNode(kind, `blk-${kind}`, { x: 100 + i * 260, y: 150 }),
        data:
          kind === "number"
            ? { value: 7.5 }
            : kind === "for"
              ? { name: "i", from: 1, to: 5 }
              : kind === "code_block"
                ? {}
                : createDefaultNode(kind, `blk-${kind}`).data,
      })),
      edges: [
        {
          id: "e-fan-1",
          source: "blk-number",
          source_port: "value",
          target: "blk-if_else",
          target_port: "left",
        },
        {
          id: "e-fan-2",
          source: "blk-number",
          source_port: "value",
          target: "blk-if_else",
          target_port: "right",
        },
        {
          id: "e-body",
          source: "blk-for",
          source_port: "body",
          target: "blk-code_block",
          target_port: "in",
        },
      ],
    };

    const { exportData } = graphToDrawflow(graph);
    expect(drawflowToGraph(exportData)).toEqual(graph);
  });

  it("synthesizes readable non-overlapping coordinates for externally saved programs missing position", () => {
    const externalGraph: Graph = {
      nodes: [
        { id: "a", kind: "start", data: {} },
        { id: "b", kind: "assign", data: { name: "x", value: 10 } },
        { id: "c", kind: "output", data: { value: 10 } },
      ],
      edges: [
        { id: "e1", source: "a", source_port: "next", target: "b", target_port: "in" },
        { id: "e2", source: "b", source_port: "next", target: "c", target_port: "in" },
      ],
    };

    const { exportData } = graphToDrawflow(externalGraph);
    const decoded = drawflowToGraph(exportData);
    expect(decoded.nodes).toHaveLength(3);

    const coords = decoded.nodes.map((n) => n.position);
    for (const pos of coords) {
      expect(pos).toBeDefined();
      expect(Number.isFinite(pos!.x)).toBe(true);
      expect(Number.isFinite(pos!.y)).toBe(true);
    }

    // No two synthesized coordinates overlap
    for (let i = 0; i < coords.length; i += 1) {
      for (let j = i + 1; j < coords.length; j += 1) {
        const dx = Math.abs(coords[i]!.x - coords[j]!.x);
        const dy = Math.abs(coords[i]!.y - coords[j]!.y);
        expect(dx >= 40 || dy >= 40).toBe(true);
      }
    }
  });

  it("handles empty drafts and falls back to createEdgeId when edgeIds metadata is absent", () => {
    const empty = graphToDrawflow({ nodes: [], edges: [] });
    expect(drawflowToGraph(empty.exportData)).toEqual({ nodes: [], edges: [] });

    const { exportData } = graphToDrawflow({
      nodes: [
        { id: "s1", kind: "start", data: {}, position: { x: 80, y: 120 } },
        { id: "o1", kind: "output", data: {}, position: { x: 360, y: 120 } },
      ],
      edges: [
        { id: "ext-edge", source: "s1", source_port: "next", target: "o1", target_port: "in" },
      ],
    });

    // Clear edgeIds metadata to simulate a wire added directly in Drawflow
    exportData.drawflow.Home.data["1"]!.data.edgeIds = {};
    const decoded = drawflowToGraph(exportData);
    expect(decoded.edges).toEqual([
      {
        id: "s1:next->o1:in",
        source: "s1",
        source_port: "next",
        target: "o1",
        target_port: "in",
      },
    ]);
  });
});
