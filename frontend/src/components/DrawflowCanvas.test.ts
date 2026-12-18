import { fireEvent, render, screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import type { ProgramApiClient } from "../api/programClient";
import { createDrawflowAdapter } from "../canvas/drawflowAdapter";
import { BLOCK_DND_MIME, BLOCK_KINDS } from "../domain/programModel";
import { useEditorWorkspace } from "../state/useEditorWorkspace";
import DrawflowCanvas from "./DrawflowCanvas.vue";

function makeClient(): ProgramApiClient {
  return {
    listPrograms: vi.fn(async () => []),
    getProgram: vi.fn(),
    createProgram: vi.fn(),
    updateProgram: vi.fn(),
    runDraft: vi.fn(),
  };
}

describe("DrawflowCanvas & BlockNodeCard (T007)", () => {
  it("renders all 9 block kinds with inline editable fields, negative/decimal typing, wired override state, and zero axe violations (AC-2, AC-3, AC-11)", async () => {
    const user = userEvent.setup();
    const workspace = useEditorWorkspace(makeClient());

    for (const kind of BLOCK_KINDS) {
      if (kind !== "start") {
        workspace.addBlock(kind);
      }
    }

    const { container } = render(DrawflowCanvas, { props: { workspace } });

    // All 9 blocks appear as accessible groups on the canvas
    expect(await screen.findByRole("group", { name: /^start block/i })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /^code block/i })).toBeInTheDocument();
    const assignCard = screen.getByRole("group", { name: /^assign block/i });
    const mathCard = screen.getByRole("group", { name: /^math block/i });
    const ifCard = screen.getByRole("group", { name: /^if \/ else block/i });
    const forCard = screen.getByRole("group", { name: /^for block/i });
    const numCard = screen.getByRole("group", { name: /^number block/i });
    const varCard = screen.getByRole("group", { name: /^variable block/i });
    const outCard = screen.getByRole("group", { name: /^output block/i });
    expect(outCard).toBeInTheDocument();

    // Edit inline fields directly on blocks, including replacing a value with "-3.5"
    await user.type(within(assignCard).getByLabelText(/variable name/i), "total");
    const assignLitInput = within(assignCard).getByLabelText(/value literal/i);
    await user.type(assignLitInput, "15");
    await user.selectOptions(within(mathCard).getByLabelText(/math operator/i), "*");
    await user.selectOptions(within(ifCard).getByLabelText(/comparison operator/i), ">=");
    await user.type(within(forCard).getByLabelText(/loop variable/i), "i");
    const numValInput = within(numCard).getByLabelText(/numeric value/i);
    await user.type(numValInput, "2.5");
    await user.clear(numValInput);
    await user.type(numValInput, "-3.5");
    await user.type(within(varCard).getByLabelText(/variable name/i), "total");

    // Pressing Delete inside an inline input after selecting the block must NOT delete the block
    await user.click(numCard);
    await user.click(numValInput);
    await user.keyboard("{Delete}");
    expect(workspace.graph.value.nodes.some((n) => n.kind === "number")).toBe(true);

    const assignNode = workspace.graph.value.nodes.find((n) => n.kind === "assign")!;
    const numNode = workspace.graph.value.nodes.find((n) => n.kind === "number")!;
    expect(assignNode.data.name).toBe("total");
    expect(assignNode.data.value).toBe(15);
    expect(workspace.graph.value.nodes.find((n) => n.kind === "math")?.data.operator).toBe("*");
    expect(workspace.graph.value.nodes.find((n) => n.kind === "if_else")?.data.operator).toBe(">=");
    expect(workspace.graph.value.nodes.find((n) => n.kind === "for")?.data.name).toBe("i");
    expect(numNode.data.value).toBe(-3.5);

    // Wire Number.value -> Assign.value: inline literal input disables & displays Wired badge,
    // while retaining the fallback value 15 in node.data when disconnected!
    expect(workspace.connectPorts(numNode.id, "value", assignNode.id, "value")).toBe(true);
    await nextTick();
    await nextTick();
    const wiredAssignCard = screen.getByRole("group", { name: /^assign block/i });
    const assignValueInput = within(wiredAssignCard).getByLabelText(/value literal/i);
    expect(assignValueInput).toBeDisabled();
    expect(within(wiredAssignCard).getByText(/wired/i)).toBeInTheDocument();
    expect(workspace.graph.value.nodes.find((n) => n.id === assignNode.id)?.data.value).toBe(15);

    // Disconnect restores inline editing with the preserved literal value 15
    workspace.disconnectPorts(numNode.id, "value", assignNode.id, "value");
    await nextTick();
    await nextTick();
    const restoredAssignCard = screen.getByRole("group", { name: /^assign block/i });
    const restoredInput = within(restoredAssignCard).getByLabelText(/value literal/i);
    expect(restoredInput).not.toBeDisabled();
    expect(within(restoredAssignCard).queryByText(/wired/i)).toBeNull();
    expect(restoredInput).toHaveValue("15");

    // Automated axe-core scan on DrawflowCanvas confirms valid ARIA roles on ports & legends
    const axeResults = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
        region: { enabled: false },
      },
    });
    expect(axeResults.violations).toEqual([]);
  });

  it("places dropped palette blocks at converted canvas coordinates including non-1 zoom (F-4, AC-2)", async () => {
    const workspace = useEditorWorkspace(makeClient());
    render(DrawflowCanvas, { props: { workspace } });

    const canvasRegion = screen.getByRole("region", { name: /program canvas/i });
    vi.spyOn(canvasRegion, "getBoundingClientRect").mockReturnValue({
      left: 100,
      top: 50,
      width: 800,
      height: 600,
      right: 900,
      bottom: 650,
      x: 100,
      y: 50,
      toJSON: () => ({}),
    });

    workspace.zoomIn();
    workspace.zoomIn(); // zoom = 1.2
    workspace.setPan({ x: 20, y: 10 });
    const dropEvent = new MouseEvent("drop", {
      bubbles: true,
      cancelable: true,
      clientX: 480,
      clientY: 300,
    });
    Object.defineProperty(dropEvent, "dataTransfer", {
      value: {
        getData: (mime: string) => (mime === BLOCK_DND_MIME ? "number" : ""),
      },
    });
    await fireEvent(canvasRegion, dropEvent);

    const added = workspace.graph.value.nodes.find((n) => n.kind === "number");
    expect(added).toBeDefined();
    // (480 - 100 - 20) / 1.2 = 300, (300 - 50 - 10) / 1.2 = 200
    expect(added?.position).toEqual({ x: 300, y: 200 });
  });

  it("supports keyboard arrow nudging (16px / 48px), C wiring trigger, and deleting blocks down to empty canvas without losing focus (AC-4)", async () => {
    const user = userEvent.setup();
    const workspace = useEditorWorkspace(makeClient());
    const assign = workspace.addBlock("assign", { x: 200, y: 150 })!;

    render(DrawflowCanvas, { props: { workspace } });

    const assignCard = await screen.findByRole("group", { name: /^assign block/i });
    assignCard.focus();
    expect(assignCard).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(workspace.graph.value.nodes.find((n) => n.id === assign.id)?.position).toEqual({
      x: 216,
      y: 150,
    });

    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(workspace.graph.value.nodes.find((n) => n.id === assign.id)?.position).toEqual({
      x: 216,
      y: 198,
    });

    await user.keyboard("c");
    expect(workspace.wiringSession.value).toEqual({ nodeId: assign.id });
    workspace.closeWiringSession();

    assignCard.focus();
    await user.keyboard("{Delete}");
    expect(workspace.graph.value.nodes.find((n) => n.id === assign.id)).toBeUndefined();

    // Deleting the last remaining Start block moves focus to the canvas region, never body
    const startCard = await screen.findByRole("group", { name: /^start block/i });
    startCard.focus();
    await user.keyboard("{Delete}");
    await nextTick();
    await nextTick();
    expect(workspace.blockCount.value).toBe(0);
    expect(screen.getByRole("region", { name: /program canvas/i })).toHaveFocus();
  });

  it("rolls back invalid/occupied DrawFlow wires in DOM and syncs nudged positions to DrawFlow live data (AC-5)", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);

    const workspace = useEditorWorkspace(makeClient());
    const num1 = workspace.addBlock("number", { x: 100, y: 240 })!;
    const num2 = workspace.addBlock("number", { x: 100, y: 380 })!;
    const assign = workspace.addBlock("assign", { x: 360, y: 120 })!;

    const adapter = createDrawflowAdapter(container, {
      onNodeMoved: (id, pos) => workspace.moveNode(id, pos),
      onNodeRemoved: (id) => workspace.deleteNode(id),
      onConnectionRequested: (s, sp, t, tp) => workspace.connectPorts(s, sp, t, tp),
      onConnectionRemoved: (s, sp, t, tp) => workspace.disconnectPorts(s, sp, t, tp),
      onNodeSelected: (id) => workspace.selectNode(id),
      onPanChanged: (pan) => workspace.setPan(pan),
    });

    const slots = adapter.syncFromGraph(workspace.graph.value, workspace.selectedNodeId.value);
    expect(slots.size).toBe(4);
    expect(container.tabIndex).toBe(-1);

    // Attempt incompatible Number.value -> Assign.in -> rejected & zero DOM connections remain
    adapter.simulateConnectionForTest(num1.id, "value", assign.id, "in");
    expect(workspace.graph.value.edges).toHaveLength(0);
    expect(container.querySelectorAll(".connection")).toHaveLength(0);
    expect(workspace.announcementPriority.value).toBe("assertive");

    // Valid wire Number1.value -> Assign.value persists
    adapter.simulateConnectionForTest(num1.id, "value", assign.id, "value");
    expect(workspace.graph.value.edges).toHaveLength(1);
    expect(container.querySelectorAll(".connection")).toHaveLength(1);

    // Second wire into occupied single-slot Assign.value is rejected and original wire stays intact
    adapter.simulateConnectionForTest(num2.id, "value", assign.id, "value");
    expect(workspace.graph.value.edges).toHaveLength(1);
    expect(workspace.graph.value.edges[0]?.source).toBe(num1.id);
    expect(container.querySelectorAll(".connection")).toHaveLength(1);

    // Nudging updates DrawFlow's live internal node coordinates in place
    workspace.selectNode(assign.id);
    workspace.nudgeSelectedNode(48, 16);
    adapter.syncFromGraph(workspace.graph.value, workspace.selectedNodeId.value);
    expect(adapter.getInternalPositionForTest(assign.id)).toEqual({ x: 408, y: 136 });

    adapter.destroy();
    container.remove();
  });

  it("recomputes SVG connection paths after Teleport mounts BlockNodeCard geometry (F-1, AC-3, AC-8)", async () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const originalClientWidth = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "clientWidth",
    );
    const originalClientHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "clientHeight",
    );

    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const nodeEl = this.closest(".drawflow-node");
      const hasCard = Boolean(nodeEl?.querySelector(".block-card"));
      if (this.classList.contains("output") && hasCard) {
        return {
          x: 300,
          y: 180,
          left: 300,
          top: 180,
          width: 24,
          height: 24,
          right: 324,
          bottom: 204,
          toJSON: () => ({}),
        };
      }
      if (this.classList.contains("input") && hasCard) {
        return {
          x: 520,
          y: 200,
          left: 520,
          top: 200,
          width: 24,
          height: 24,
          right: 544,
          bottom: 224,
          toJSON: () => ({}),
        };
      }
      return originalRect.call(this);
    });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get() {
        return (this as HTMLElement).classList?.contains("drawflow") ? 1000 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get() {
        return (this as HTMLElement).classList?.contains("drawflow") ? 800 : 0;
      },
    });

    try {
      const workspace = useEditorWorkspace(makeClient());
      const start = workspace.graph.value.nodes[0]!;
      const assign = workspace.addBlock("assign", { x: 380, y: 120 })!;
      expect(workspace.connectPorts(start.id, "next", assign.id, "in")).toBe(true);

      const { container } = render(DrawflowCanvas, { props: { workspace } });
      await nextTick();
      await nextTick();

      const path = container.querySelector<SVGPathElement>(".connection .main-path");
      expect(path).not.toBeNull();
      const d = path?.getAttribute("d") ?? "";
      expect(d).toContain("300");
      expect(d).toContain("180");
      expect(d).toContain("520");
      expect(d).toContain("200");
    } finally {
      vi.restoreAllMocks();
      if (originalClientWidth) {
        Object.defineProperty(HTMLElement.prototype, "clientWidth", originalClientWidth);
      }
      if (originalClientHeight) {
        Object.defineProperty(HTMLElement.prototype, "clientHeight", originalClientHeight);
      }
    }
  });

  it("syncs native DrawFlow Ctrl+wheel zoom and pan into workspace and restores cleanly on Reset view (F-2, AC-11)", async () => {
    const workspace = useEditorWorkspace(makeClient());
    const { container } = render(DrawflowCanvas, { props: { workspace } });
    await nextTick();

    workspace.setPan({ x: 100, y: 50 });
    await nextTick();

    const host = container.querySelector<HTMLElement>(".drawflow-host");
    const precanvas = container.querySelector<HTMLElement>(".drawflow");
    expect(host).not.toBeNull();
    expect(precanvas).not.toBeNull();

    // Native DrawFlow Ctrl+wheel zoom in (deltaY < 0 -> +0.1 zoom)
    const wheelEvent = new WheelEvent("wheel", {
      ctrlKey: true,
      deltaY: -100,
      bubbles: true,
      cancelable: true,
    });
    host!.dispatchEvent(wheelEvent);
    await nextTick();

    expect(workspace.zoom.value).toBe(1.1);
    expect(workspace.pan.value).toEqual({ x: 110, y: 55 });

    // Reset view must snap both workspace state and DrawFlow precanvas transform back to 100% / (0, 0)
    workspace.resetView();
    await nextTick();

    expect(workspace.zoom.value).toBe(1);
    expect(workspace.pan.value).toEqual({ x: 0, y: 0 });
    expect(precanvas!.style.transform).toBe("translate(0px, 0px) scale(1)");
  });
});
