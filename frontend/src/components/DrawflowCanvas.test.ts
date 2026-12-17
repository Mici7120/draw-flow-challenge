import { fireEvent, render, screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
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
  };
}

describe("DrawflowCanvas & BlockNodeCard (T007)", () => {
  it("renders all 9 block kinds with inline editable fields and preserves wired override state (AC-2, AC-3)", async () => {
    const user = userEvent.setup();
    const workspace = useEditorWorkspace(makeClient());

    for (const kind of BLOCK_KINDS) {
      if (kind !== "start") {
        workspace.addBlock(kind);
      }
    }

    render(DrawflowCanvas, { props: { workspace } });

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

    // Edit inline fields directly on blocks
    await user.type(within(assignCard).getByLabelText(/variable name/i), "total");
    await user.type(within(assignCard).getByLabelText(/value literal/i), "15");
    await user.selectOptions(within(mathCard).getByLabelText(/math operator/i), "*");
    await user.selectOptions(within(ifCard).getByLabelText(/comparison operator/i), ">=");
    await user.type(within(forCard).getByLabelText(/loop variable/i), "i");
    await user.type(within(numCard).getByLabelText(/numeric value/i), "2.5");
    await user.type(within(varCard).getByLabelText(/variable name/i), "total");

    const assignNode = workspace.graph.value.nodes.find((n) => n.kind === "assign")!;
    const numNode = workspace.graph.value.nodes.find((n) => n.kind === "number")!;
    expect(assignNode.data.name).toBe("total");
    expect(assignNode.data.value).toBe(15);
    expect(workspace.graph.value.nodes.find((n) => n.kind === "math")?.data.operator).toBe("*");
    expect(workspace.graph.value.nodes.find((n) => n.kind === "if_else")?.data.operator).toBe(">=");
    expect(workspace.graph.value.nodes.find((n) => n.kind === "for")?.data.name).toBe("i");
    expect(numNode.data.value).toBe(2.5);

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
  });

  it("places dropped palette blocks at converted canvas coordinates (F-4, AC-2)", async () => {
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

    workspace.setPan({ x: 20, y: 10 });
    const dropEvent = new MouseEvent("drop", {
      bubbles: true,
      cancelable: true,
      clientX: 420,
      clientY: 260,
    });
    Object.defineProperty(dropEvent, "dataTransfer", {
      value: {
        getData: (mime: string) => (mime === BLOCK_DND_MIME ? "number" : ""),
      },
    });
    await fireEvent(canvasRegion, dropEvent);

    const added = workspace.graph.value.nodes.find((n) => n.kind === "number");
    expect(added).toBeDefined();
    // (420 - 100 - 20) / 1 = 300, (260 - 50 - 10) / 1 = 200
    expect(added?.position).toEqual({ x: 300, y: 200 });
  });

  it("supports keyboard arrow nudging (16px / 48px), C wiring trigger, and Delete on focused blocks (AC-4)", async () => {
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
  });

  it("immediately rolls back invalid DrawFlow connections when onConnectionRequested returns false (AC-5)", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);

    const workspace = useEditorWorkspace(makeClient());
    const num = workspace.addBlock("number", { x: 100, y: 240 })!;
    const assign = workspace.addBlock("assign", { x: 360, y: 120 })!;

    const adapter = createDrawflowAdapter(container, {
      onNodeMoved: (id, pos) => workspace.moveNode(id, pos),
      onConnectionRequested: (s, sp, t, tp) => workspace.connectPorts(s, sp, t, tp),
      onConnectionRemoved: (s, sp, t, tp) => workspace.disconnectPorts(s, sp, t, tp),
      onNodeSelected: (id) => workspace.selectNode(id),
      onPanChanged: (pan) => workspace.setPan(pan),
    });

    const slots = adapter.syncFromGraph(workspace.graph.value, workspace.selectedNodeId.value);
    expect(slots.size).toBe(3);

    // Attempt incompatible Number.value -> Assign.in via real DrawFlow connection event
    adapter.simulateConnectionForTest?.(num.id, "value", assign.id, "in");
    expect(workspace.graph.value.edges).toHaveLength(0);
    expect(workspace.announcementPriority.value).toBe("assertive");

    // Attempt valid Number.value -> Assign.value -> persists cleanly
    adapter.simulateConnectionForTest?.(num.id, "value", assign.id, "value");
    expect(workspace.graph.value.edges).toHaveLength(1);

    adapter.destroy();
    container.remove();
  });
});
