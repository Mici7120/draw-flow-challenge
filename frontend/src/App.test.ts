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

  return {
    client: { listPrograms, getProgram, createProgram, updateProgram },
    store,
    spies: { listPrograms, getProgram, createProgram, updateProgram },
  };
}

describe("App full workspace integration (T008)", () => {
  it("renders initial workspace (starter Start, collapsed drawer, landmarks) with zero axe-core violations (AC-1, AC-11)", async () => {
    const { client } = createTestClient();
    const { container } = render(App, { props: { client } });

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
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

  it("completes a 100% mouse-free keyboard authoring, wiring, save, and drawer load journey (AC-4, AC-7, AC-8)", async () => {
    const user = userEvent.setup();
    const { client, store, spies } = createTestClient();
    render(App, { props: { client } });

    // 1. Add Output and Number blocks using keyboard Enter only (zero clicks)
    const addOutputBtn = screen.getByRole("button", { name: /add output block/i });
    addOutputBtn.focus();
    await user.keyboard("{Enter}");
    const outputCard = await screen.findByRole("group", { name: /^output block/i });
    expect(outputCard).toHaveFocus();

    // Nudge Output block with ArrowRight (+16px)
    await user.keyboard("{ArrowRight}");

    const addNumberBtn = screen.getByRole("button", { name: /add number block/i });
    addNumberBtn.focus();
    await user.keyboard("{Enter}");
    const numberCard = await screen.findByRole("group", { name: /^number block/i });
    expect(numberCard).toHaveFocus();

    // Edit inline value on Number block using keyboard
    const numInput = within(numberCard).getByLabelText(/numeric value/i);
    numInput.focus();
    await user.keyboard("42");

    // 2. Cycle to Start block via "]" and wire Start.next -> Output.in using "c" dialog
    numberCard.focus();
    await user.keyboard("]");
    const startCard = screen.getByRole("group", { name: /^start block/i });
    expect(startCard).toHaveFocus();

    await user.keyboard("c");
    expect(
      await screen.findByRole("dialog", { name: /connect & disconnect ports/i }),
    ).toBeInTheDocument();
    const connectBtn = screen.getByRole("button", { name: /^connect$/i });
    connectBtn.focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /connect & disconnect ports/i })).toBeNull();

    // 3. Name the program (including "?" and "c" characters to prove shortcuts don't hijack typing)
    const nameInput = screen.getByLabelText(/program name/i);
    nameInput.focus();
    await user.keyboard("Keyboard? Check");
    expect(screen.queryByRole("dialog", { name: /keyboard shortcuts/i })).toBeNull();

    // 4. Save via Ctrl+S
    await user.keyboard("{Control>}s{/Control}");
    await nextTick();
    expect(spies.createProgram).toHaveBeenCalledTimes(1);
    const saved = [...store.values()][0]!;
    expect(saved.name).toBe("Keyboard? Check");
    expect(saved.graph.nodes).toHaveLength(3);
    expect(saved.graph.edges).toHaveLength(1);
    expect(saved.graph.nodes.find((n) => n.kind === "number")?.data.value).toBe(42);
    expect(screen.queryByText(/unsaved/i)).toBeNull();

    // 5. Toggle Saved Programs drawer via Ctrl+O and load via Enter
    await user.keyboard("{Control>}o{/Control}");
    const drawer = await screen.findByRole("complementary", { name: /saved programs/i });
    const savedBtn = within(drawer).getByRole("button", { name: /keyboard\? check/i });
    savedBtn.focus();
    await user.keyboard("{Enter}");
    expect(spies.getProgram).toHaveBeenCalledWith(saved.id);
  });

  it("enforces beforeunload dirty guard, input-safe ? shortcuts help, and Ctrl+S blank-name focus (AC-9, AC-10, AC-11)", async () => {
    const user = userEvent.setup();
    const { client } = createTestClient();
    render(App, { props: { client } });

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

    // Pressing "?" outside inputs opens Keyboard Shortcuts dialog, Escape dismisses
    const varCard = await screen.findByRole("group", { name: /^variable block/i });
    varCard.focus();
    await user.keyboard("?");
    expect(await screen.findByRole("dialog", { name: /keyboard shortcuts/i })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /keyboard shortcuts/i })).toBeNull();
  });
});
