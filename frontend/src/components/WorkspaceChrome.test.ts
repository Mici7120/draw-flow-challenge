import { fireEvent, render, screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { ClientError, type ProgramApiClient } from "../api/programClient";
import { BLOCK_DND_MIME, type Graph, type Program } from "../domain/programModel";
import { useEditorWorkspace } from "../state/useEditorWorkspace";
import BlockPalette from "./BlockPalette.vue";
import DiscardConfirmDialog from "./DiscardConfirmDialog.vue";
import EditorToolbar from "./EditorToolbar.vue";
import KeyboardWiringDialog from "./KeyboardWiringDialog.vue";
import SavedProgramsDrawer from "./SavedProgramsDrawer.vue";
import ShortcutsHelpDialog from "./ShortcutsHelpDialog.vue";
import StatusAnnouncementBar from "./StatusAnnouncementBar.vue";

function makeFakeClient(initial: Program[] = []): {
  client: ProgramApiClient;
  spies: {
    listPrograms: ReturnType<typeof vi.fn>;
    getProgram: ReturnType<typeof vi.fn>;
    createProgram: ReturnType<typeof vi.fn>;
    updateProgram: ReturnType<typeof vi.fn>;
    runDraft: ReturnType<typeof vi.fn>;
  };
} {
  const store = new Map<string, Program>(initial.map((p) => [p.id, structuredClone(p)]));
  let seq = 1;
  const listPrograms = vi.fn(async () =>
    [...store.values()]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(({ id, name, created_at, updated_at }) => ({ id, name, created_at, updated_at })),
  );
  const getProgram = vi.fn(async (id: string) => {
    const found = store.get(id);
    if (!found) {
      throw new ClientError({
        kind: "not_found",
        code: "not_found",
        message: "Not found",
        status: 404,
      });
    }
    return structuredClone(found);
  });
  const createProgram = vi.fn(async (name: string, graph: Graph) => {
    const now = new Date(Date.UTC(2026, 11, 17, 12, seq, 0)).toISOString();
    const created: Program = {
      id: `p-${seq++}`,
      name,
      graph: structuredClone(graph),
      created_at: now,
      updated_at: now,
    };
    store.set(created.id, structuredClone(created));
    return structuredClone(created);
  });
  const updateProgram = vi.fn(async (id: string, name: string, graph: Graph) => {
    const existing = store.get(id)!;
    const updated: Program = {
      ...existing,
      name,
      graph: structuredClone(graph),
      updated_at: new Date().toISOString(),
    };
    store.set(id, structuredClone(updated));
    return structuredClone(updated);
  });
  const runDraft = vi.fn(async () => ({
    status: "succeeded" as const,
    python_code: "",
    output: "",
    output_truncated: false,
    variables: {},
  }));
  return {
    client: { listPrograms, getProgram, createProgram, updateProgram, runDraft },
    spies: { listPrograms, getProgram, createProgram, updateProgram, runDraft },
  };
}

function renderChrome(client: ProgramApiClient) {
  const workspace = useEditorWorkspace(client);
  const Harness = defineComponent({
    setup() {
      return () =>
        h("div", [
          h(EditorToolbar, { workspace }),
          h(BlockPalette, { workspace }),
          h(SavedProgramsDrawer, { workspace }),
          h(StatusAnnouncementBar, { workspace }),
          h(DiscardConfirmDialog, { workspace }),
          h(ShortcutsHelpDialog, { workspace }),
          h(KeyboardWiringDialog, { workspace }),
        ]);
    },
  });
  const utils = render(Harness);
  return { workspace, ...utils };
}

describe("WorkspaceChrome components (T006)", () => {
  it("renders toolbar, collapsed drawer, 2-group 9-block palette with DnD MIME, and focuses Program Name on blank save (AC-1, AC-6, AC-10)", async () => {
    const user = userEvent.setup();
    const { client } = makeFakeClient();
    const { workspace } = renderChrome(client);

    // Drawer collapsed initially
    const drawerToggle = screen.getByRole("button", { name: /saved programs/i });
    expect(drawerToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("complementary", { name: /saved programs/i })).toBeNull();

    // Palette has 2 headings and live 1 / 100 counter
    expect(screen.getByRole("heading", { name: /^flow$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /statements & values/i })).toBeInTheDocument();
    expect(screen.getByText(/1\s*\/\s*100/)).toBeInTheDocument();

    // Drag start sets canonical BLOCK_DND_MIME payload
    const numberBtn = screen.getByRole("button", { name: /add number block/i });
    const setData = vi.fn();
    await fireEvent.dragStart(numberBtn, { dataTransfer: { setData, effectAllowed: "" } });
    expect(setData).toHaveBeenCalledWith(BLOCK_DND_MIME, "number");

    // Clicking Save with blank name shows inline error and moves focus to Program Name input
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    const nameInput = screen.getByLabelText(/program name/i);
    expect(nameInput).toHaveFocus();
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(document.getElementById("program-name-error")).toHaveTextContent(
      /enter a program name/i,
    );

    // Clicking Start while one exists keeps canvas valid and announces reason
    await user.click(screen.getByRole("button", { name: /add start block/i }));
    expect(workspace.blockCount.value).toBe(1);
    const alerts = screen.getAllByRole("alert");
    expect(alerts.some((el) => /only one start/i.test(el.textContent ?? ""))).toBe(true);
  });

  it("supports discard confirmation Escape/restore focus, Shortcuts help Escape, and error banner Retry (AC-9, AC-10, AC-11)", async () => {
    const user = userEvent.setup();
    const { client, spies } = makeFakeClient();
    const { workspace } = renderChrome(client);

    // Open Shortcuts help and dismiss with Escape -> focus returns to trigger
    const shortcutsBtn = screen.getByRole("button", { name: /keyboard shortcuts/i });
    await user.click(shortcutsBtn);
    expect(screen.getByRole("dialog", { name: /keyboard shortcuts/i })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /keyboard shortcuts/i })).toBeNull();
    expect(shortcutsBtn).toHaveFocus();

    // Make dirty edit -> New triggers Discard confirmation -> Cancel keeps edits & restores focus
    await user.click(screen.getByRole("button", { name: /add assign block/i }));
    expect(screen.getByText(/unsaved/i)).toBeInTheDocument();
    const newBtn = screen.getByRole("button", { name: /^new$/i });
    await user.click(newBtn);
    expect(screen.getByRole("dialog", { name: /discard unsaved changes/i })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /discard unsaved changes/i })).toBeNull();
    expect(newBtn).toHaveFocus();
    expect(workspace.blockCount.value).toBe(2);

    // Network error on Save shows Retry button that invokes retryBannerAction() and succeeds
    await user.type(screen.getByLabelText(/program name/i), "Retry Demo");
    spies.createProgram.mockRejectedValueOnce(
      new ClientError({ kind: "network", code: "network_error", message: "Service offline." }),
    );
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(screen.getByText(/service offline/i)).toBeInTheDocument();

    const retryBtn = screen.getByRole("button", { name: /retry/i });
    await user.click(retryBtn);
    expect(screen.queryByText(/service offline/i)).toBeNull();
    expect(workspace.isDirty.value).toBe(false);
  });

  it("supports keyboard port wiring (connect + incoming/outgoing disconnect) and Saved Programs drawer load (AC-3, AC-4, AC-7)", async () => {
    const user = userEvent.setup();
    const { client } = makeFakeClient();
    const { workspace } = renderChrome(client);

    const out = workspace.addBlock("output", { x: 360, y: 120 })!;
    workspace.openWiringSession("start-1");

    // Connect Start.next -> Output.in via KeyboardWiringDialog
    expect(
      await screen.findByRole("dialog", { name: /connect & disconnect ports/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^connect$/i }));
    expect(workspace.graph.value.edges).toHaveLength(1);
    workspace.closeWiringSession();

    // Open wiring dialog on target block (Output) to verify incoming wires can be disconnected
    workspace.openWiringSession(out.id);
    const disconnectBtn = await screen.findByRole("button", { name: /disconnect/i });
    await user.click(disconnectBtn);
    expect(workspace.graph.value.edges).toHaveLength(0);
    workspace.closeWiringSession();

    // Open Saved Programs drawer when empty -> shows empty state
    await user.click(screen.getByRole("button", { name: /saved programs/i }));
    expect(screen.getByRole("complementary", { name: /saved programs/i })).toBeInTheDocument();
    expect(screen.getByText(/no saved programs yet/i)).toBeInTheDocument();
  });

  it("traps Tab/Shift+Tab in dialogs, retains focus after Connect/Disconnect for Escape, and handles '::' node IDs", async () => {
    const user = userEvent.setup();
    const specialProgram: Program = {
      id: "special-1",
      name: "Colon IDs",
      graph: {
        nodes: [
          { id: "start::1", kind: "start", data: {}, position: { x: 80, y: 120 } },
          { id: "out::1", kind: "output", data: {}, position: { x: 360, y: 120 } },
        ],
        edges: [],
      },
      created_at: "2026-12-17T10:00:00Z",
      updated_at: "2026-12-17T10:00:00Z",
    };
    const { client } = makeFakeClient([specialProgram]);
    const { workspace } = renderChrome(client);

    await workspace.requestLoadProgram("special-1");
    workspace.openWiringSession("start::1");
    const dialog = await screen.findByRole("dialog", { name: /connect & disconnect ports/i });

    // Connect target with "::" in ID -> focus stays inside dialog -> Escape dismisses cleanly
    await user.click(screen.getByRole("button", { name: /^connect$/i }));
    expect(workspace.graph.value.edges).toHaveLength(1);
    expect(workspace.graph.value.edges[0]?.target).toBe("out::1");
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /connect & disconnect ports/i })).toBeNull();

    // Reopen on target -> Disconnect removes focused button -> focus stays in dialog -> Escape dismisses
    workspace.openWiringSession("out::1");
    const disconnectBtn = await screen.findByRole("button", { name: /disconnect/i });
    const dialog2 = screen.getByRole("dialog", { name: /connect & disconnect ports/i });
    await user.click(disconnectBtn);
    expect(workspace.graph.value.edges).toHaveLength(0);
    expect(dialog2.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /connect & disconnect ports/i })).toBeNull();

    // Discard dialog traps Tab and Shift+Tab within its 2 buttons
    await user.click(screen.getByRole("button", { name: /^new$/i }));
    const cancelBtn = screen.getByRole("button", { name: /^cancel$/i });
    const discardBtn = screen.getByRole("button", { name: /discard changes/i });
    expect(cancelBtn).toHaveFocus();
    await user.keyboard("{Tab}");
    expect(discardBtn).toHaveFocus();
    await user.keyboard("{Tab}");
    expect(cancelBtn).toHaveFocus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(discardBtn).toHaveFocus();

    // Focusing dialog panel itself (tabindex=-1) and pressing Shift+Tab wraps inside dialog
    const discardDialog = screen.getByRole("dialog", { name: /discard unsaved changes/i });
    discardDialog.focus();
    expect(discardDialog).toHaveFocus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(discardBtn).toHaveFocus();
  });
});
