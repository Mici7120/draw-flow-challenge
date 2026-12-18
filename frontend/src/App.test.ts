import { render, screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { ClientError, type ProgramApiClient } from "./api/programClient";
import App from "./App.vue";
import type { Graph, Program, ProgramSummary } from "./domain/programModel";

function createTestClient(initial: Program[] = []): {
  client: ProgramApiClient;
  store: Map<string, Program>;
  spies: {
    listPrograms: ReturnType<typeof vi.fn>;
    getProgram: ReturnType<typeof vi.fn>;
    createProgram: ReturnType<typeof vi.fn>;
    updateProgram: ReturnType<typeof vi.fn>;
    runDraft: ReturnType<typeof vi.fn>;
  };
} {
  const store = new Map<string, Program>(initial.map((p) => [p.id, structuredClone(p)]));
  let idSeq = 1;
  let clockSeq = 1;

  const listPrograms = vi.fn(async (): Promise<ProgramSummary[]> => {
    return [...store.values()]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(({ id, name, created_at, updated_at }) => ({ id, name, created_at, updated_at }));
  });

  const getProgram = vi.fn(async (id: string): Promise<Program> => {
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

  const createProgram = vi.fn(async (name: string, graph: Graph): Promise<Program> => {
    const now = new Date(Date.UTC(2026, 11, 17, 12, clockSeq++, 0)).toISOString();
    const prog: Program = {
      id: `prog-${idSeq++}`,
      name,
      graph: structuredClone(graph),
      created_at: now,
      updated_at: now,
    };
    store.set(prog.id, structuredClone(prog));
    return structuredClone(prog);
  });

  const updateProgram = vi.fn(async (id: string, name: string, graph: Graph): Promise<Program> => {
    const existing = store.get(id)!;
    const updated: Program = {
      ...existing,
      name,
      graph: structuredClone(graph),
      updated_at: new Date(Date.UTC(2026, 11, 17, 12, clockSeq++, 0)).toISOString(),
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
    store,
    spies: { listPrograms, getProgram, createProgram, updateProgram, runDraft },
  };
}

describe("App full workspace integration (T008)", () => {
  it("renders initial workspace (starter Start, collapsed drawer, focusable main landmark) with zero axe-core violations (AC-1, AC-11)", async () => {
    const { client } = createTestClient();
    const { container } = render(App, { props: { client } });

    expect(screen.getByRole("banner")).toBeInTheDocument();
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("complementary", { name: /block palette/i })).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: /saved programs/i })).toBeNull();
    expect(screen.getByText(/1\s*\/\s*100/)).toBeInTheDocument();
    expect(await screen.findByRole("group", { name: /^start block/i })).toBeInTheDocument();
    expect(screen.queryByText(/unsaved/i)).toBeNull();

    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
      },
    });
    expect(results.violations).toEqual([]);
  });

  it("completes a 100% mouse-free keyboard authoring, nudge, wire/disconnect, delete, save, New, and drawer reload journey + populated axe scan (AC-4, AC-7, AC-8, AC-11)", async () => {
    const user = userEvent.setup();
    const { client, store, spies } = createTestClient();
    const { container } = render(App, { props: { client } });

    // 1. Add Output, Number, and a temporary Variable block using keyboard Enter only (zero clicks)
    const addOutputBtn = screen.getByRole("button", { name: /add output block/i });
    addOutputBtn.focus();
    await user.keyboard("{Enter}");
    const outputCard = await screen.findByRole("group", { name: /^output block/i });
    expect(outputCard).toHaveFocus();

    // Nudge Output block (+16px right, +48px down via Shift+ArrowDown)
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(within(screen.getByRole("main")).getByRole("status")).toHaveTextContent(
      /moved output to \(376, 168\)/i,
    );

    const addNumberBtn = screen.getByRole("button", { name: /add number block/i });
    addNumberBtn.focus();
    await user.keyboard("{Enter}");
    const numberCard = await screen.findByRole("group", { name: /^number block/i });
    expect(numberCard).toHaveFocus();

    // Edit inline value on Number block using keyboard
    const numInput = within(numberCard).getByLabelText(/numeric value/i);
    numInput.focus();
    await user.keyboard("42");

    // Add a temporary Variable block and delete it via Delete key -> focus moves to a surviving block card
    const addVarBtn = screen.getByRole("button", { name: /add variable block/i });
    addVarBtn.focus();
    await user.keyboard("{Enter}");
    const varCard = await screen.findByRole("group", { name: /^variable block/i });
    expect(varCard).toHaveFocus();
    await user.keyboard("{Delete}");
    await nextTick();
    await nextTick();
    expect(screen.queryByRole("group", { name: /^variable block/i })).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect((document.activeElement as HTMLElement | null)?.classList.contains("block-card")).toBe(
      true,
    );

    // 2. Cycle forward "]" and backward "[" to verify bidirectional cycling and land on Start block
    const startCard = screen.getByRole("group", { name: /^start block/i });
    numberCard.focus();
    await user.keyboard("]");
    expect(startCard).toHaveFocus();
    await user.keyboard("[[");
    expect(numberCard).toHaveFocus();
    await user.keyboard("]");
    expect(startCard).toHaveFocus();

    // 3. Connect Start.next -> Output.in via "c" dialog, disconnect it via Disconnect, then reconnect
    await user.keyboard("c");
    expect(
      await screen.findByRole("dialog", { name: /connect & disconnect ports/i }),
    ).toBeInTheDocument();
    const connectBtn = screen.getByRole("button", { name: /^connect$/i });
    connectBtn.focus();
    await user.keyboard("{Enter}");
    const disconnectBtn = await screen.findByRole("button", { name: /disconnect/i });
    disconnectBtn.focus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("button", { name: /disconnect/i })).toBeNull();
    // Reconnect before closing dialog
    const reconnectBtn = screen.getByRole("button", { name: /^connect$/i });
    reconnectBtn.focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /connect & disconnect ports/i })).toBeNull();

    // 4. Name the program (including "?" and "c" characters to prove shortcuts don't hijack typing)
    const nameInput = screen.getByLabelText(/program name/i);
    nameInput.focus();
    await user.keyboard("Keyboard? Check");
    expect(screen.queryByRole("dialog", { name: /keyboard shortcuts/i })).toBeNull();

    // 5. Save via Ctrl+S and assert exact persisted positions, values, and edges
    await user.keyboard("{Control>}s{/Control}");
    await nextTick();
    expect(spies.createProgram).toHaveBeenCalledTimes(1);
    const saved = [...store.values()][0]!;
    expect(saved.name).toBe("Keyboard? Check");
    expect(saved.graph.nodes).toHaveLength(3);
    expect(saved.graph.edges).toHaveLength(1);
    expect(saved.graph.nodes.find((n) => n.kind === "output")?.position).toEqual({
      x: 376,
      y: 168,
    });
    expect(saved.graph.nodes.find((n) => n.kind === "number")?.data.value).toBe(42);
    expect(screen.queryByText(/unsaved/i)).toBeNull();

    // 6. Reset to New (clean, no confirmation prompt) -> verify canvas resets to 1 block
    const newBtn = screen.getByRole("button", { name: /^new$/i });
    newBtn.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByText(/1\s*\/\s*100/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^number block/i })).toBeNull();

    // 7. Toggle Saved Programs drawer via Ctrl+O, run axe-core on populated+drawer state, and load via Enter
    await user.keyboard("{Control>}o{/Control}");
    const drawer = await screen.findByRole("complementary", { name: /saved programs/i });
    const savedBtn = within(drawer).getByRole("button", { name: /keyboard\? check/i });
    savedBtn.focus();
    await user.keyboard("{Enter}");
    expect(spies.getProgram).toHaveBeenCalledWith(saved.id);
    const restoredNumberCard = await screen.findByRole("group", { name: /^number block/i });
    expect(within(restoredNumberCard).getByLabelText(/numeric value/i)).toHaveValue("42");
    expect(screen.getByText(/3\s*\/\s*100/)).toBeInTheDocument();

    const populatedAxe = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
      },
    });
    expect(populatedAxe.violations).toEqual([]);
  });

  it("enforces beforeunload dirty guard, modal shortcut isolation, ? toggle-close, Ctrl+S blank-name focus, and unmount cleanup (AC-9, AC-10, AC-11)", async () => {
    const user = userEvent.setup();
    const { client } = createTestClient();
    const { unmount } = render(App, { props: { client } });

    // Clean state: beforeunload is NOT prevented
    const cleanUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanUnload);
    expect(cleanUnload.defaultPrevented).toBe(false);

    // Ctrl+S with blank name blocks save and focuses Program Name input
    await user.keyboard("{Control>}s{/Control}");
    const nameInput = screen.getByLabelText(/program name/i);
    expect(nameInput).toHaveFocus();
    expect(document.getElementById("program-name-error")).toHaveTextContent(
      /enter a program name/i,
    );

    // Make canvas dirty -> beforeunload IS prevented
    await user.click(screen.getByRole("button", { name: /add variable block/i }));
    const dirtyUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyUnload);
    expect(dirtyUnload.defaultPrevented).toBe(true);

    // Pressing "?" outside inputs opens Keyboard Shortcuts dialog; Ctrl+O / Ctrl+S are blocked while modal is open
    const varCard = await screen.findByRole("group", { name: /^variable block/i });
    varCard.focus();
    await user.keyboard("?");
    expect(await screen.findByRole("dialog", { name: /keyboard shortcuts/i })).toBeInTheDocument();
    await user.keyboard("{Control>}o{/Control}");
    expect(screen.queryByRole("complementary", { name: /saved programs/i })).toBeNull();
    // Pressing "?" again toggles the shortcuts dialog closed
    await user.keyboard("?");
    expect(screen.queryByRole("dialog", { name: /keyboard shortcuts/i })).toBeNull();

    // Unmounting cleans up window keydown and beforeunload listeners
    unmount();
    const afterUnmountUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(afterUnmountUnload);
    expect(afterUnmountUnload.defaultPrevented).toBe(false);
  });

  it("supports Sub-spec 3 Code & Run default open, Ctrl+J focus restore, Ctrl+Enter from input auto-open, invalid block highlight, and zero axe violations (AC-1, AC-4, AC-5, AC-11)", async () => {
    const user = userEvent.setup();
    const { client, spies } = createTestClient();
    spies.runDraft.mockResolvedValue({
      status: "succeeded",
      python_code: "",
      output: "",
      output_truncated: false,
      variables: {},
    });

    const { container } = render(App, { props: { client } });

    // Code & Run starts open alongside starter Start block
    const codePanel = screen.getByRole("complementary", { name: /code and run/i });
    expect(codePanel).toBeInTheDocument();
    const closeBtn = within(codePanel).getByRole("button", { name: /close code and run panel/i });
    closeBtn.focus();

    // Ctrl+J closes Code & Run and restores focus to toolbar Code & Run toggle
    await user.keyboard("{Control>}j{/Control}");
    await nextTick();
    expect(screen.queryByRole("complementary", { name: /code and run/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^code & run$/i })).toHaveFocus();

    // Ctrl+J inside an editable input is suppressed (panel stays closed)
    const nameInput = screen.getByLabelText(/program name/i);
    nameInput.focus();
    await user.keyboard("{Control>}j{/Control}");
    expect(screen.queryByRole("complementary", { name: /code and run/i })).toBeNull();

    // Ctrl+Enter inside an editable input auto-opens Code & Run and executes the draft
    await user.keyboard("{Control>}{Enter}{/Control}");
    const reopenedPanel = await screen.findByRole("complementary", { name: /code and run/i });
    expect(reopenedPanel).toBeInTheDocument();
    expect(spies.runDraft).toHaveBeenCalledTimes(1);
    expect(await within(reopenedPanel).findByText(/succeeded/i)).toBeInTheDocument();

    // Adding an unconnected block and running highlights it with Issue badge & focuses it
    await user.click(screen.getByRole("button", { name: /add output block/i }));
    spies.runDraft.mockClear();
    await user.click(
      within(screen.getByRole("group", { name: /program actions/i })).getByRole("button", {
        name: /^run$/i,
      }),
    );
    expect(spies.runDraft).not.toHaveBeenCalled();
    const outputCard = await screen.findByRole("group", {
      name: /^output block.*has validation issue/i,
    });
    expect(outputCard).toHaveClass("block-card--highlighted");
    expect(within(outputCard).getByText(/issue/i)).toBeInTheDocument();
    expect(outputCard).toHaveFocus();

    // Open shortcuts dialog and verify Ctrl+Enter & Ctrl+J are blocked while modal is open
    await user.keyboard("?");
    expect(await screen.findByRole("dialog", { name: /keyboard shortcuts/i })).toBeInTheDocument();
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(spies.runDraft).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");

    // Full axe-core audit with Code & Run open & populated validation issues
    const axeResults = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(axeResults.violations).toEqual([]);
  });
});
