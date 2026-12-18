import { render, screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ProgramApiClient, RunResult } from "../api/programClient";
import { useEditorWorkspace } from "../state/useEditorWorkspace";
import CodeRunPanel from "./CodeRunPanel.vue";

function makeClient(runImpl?: () => Promise<RunResult>): ProgramApiClient {
  return {
    listPrograms: vi.fn(async () => []),
    getProgram: vi.fn(),
    createProgram: vi.fn(),
    updateProgram: vi.fn(),
    runDraft: vi.fn(
      runImpl ??
        (async (): Promise<RunResult> => ({
          status: "succeeded",
          python_code: "",
          output: "",
          output_truncated: false,
          variables: {},
        })),
    ),
  };
}

describe("CodeRunPanel (T005)", () => {
  it("shows empty guidance with Copy disabled, Run enabled, and renders syntax-highlighted Sum Demo + Copy success/failure (AC-1, AC-2, AC-3)", async () => {
    const user = userEvent.setup();
    const ws = useEditorWorkspace(makeClient());
    render(CodeRunPanel, { props: { workspace: ws } });

    expect(screen.getByRole("complementary", { name: /code and run/i })).toBeInTheDocument();
    expect(screen.getByText(/no executable statements yet/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^copy$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^run$/i })).toBeEnabled();

    // Wire Sum Demo: x = 2 + 3; print(x)
    const startId = ws.graph.value.nodes[0]!.id;
    const assign = ws.addBlock("assign")!;
    ws.updateNodeData(assign.id, { name: "x" });
    const math = ws.addBlock("math")!;
    ws.updateNodeData(math.id, { operator: "+", left: 2, right: 3 });
    const out = ws.addBlock("output")!;
    const vx = ws.addBlock("variable")!;
    ws.updateNodeData(vx.id, { name: "x" });
    ws.connectPorts(startId, "next", assign.id, "in");
    ws.connectPorts(math.id, "value", assign.id, "value");
    ws.connectPorts(assign.id, "next", out.id, "in");
    ws.connectPorts(vx.id, "value", out.id, "value");

    const codeRegion = await screen.findByLabelText(/generated python 3\.12 code/i);
    expect(codeRegion.textContent).toContain("x = 2 + 3");
    expect(codeRegion.textContent).toContain("print(x)");

    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const copyBtn = screen.getByRole("button", { name: /^copy$/i });
    expect(copyBtn).toBeEnabled();
    await user.click(copyBtn);
    expect(writeText).toHaveBeenCalledWith("x = 2 + 3\nprint(x)");
    expect(await screen.findByText(/copied python code/i)).toBeInTheDocument();

    // Clipboard rejection shows safe inline error without crashing
    writeText.mockRejectedValueOnce(new Error("permission denied"));
    await user.click(copyBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not copy python code/i);
  });

  it("renders validation checklist with click-to-focus block jump on invalid drafts (AC-4)", async () => {
    const user = userEvent.setup();
    const ws = useEditorWorkspace(makeClient());
    const floating = ws.addBlock("assign")!;
    ws.updateNodeData(floating.id, { name: "for" });

    const { emitted } = render(CodeRunPanel, { props: { workspace: ws } });
    expect(screen.getByRole("button", { name: /^copy$/i })).toBeDisabled();

    const checklist = screen.getByRole("region", { name: /validation issues/i });
    const issueBtn = within(checklist).getAllByRole("button")[0]!;
    await user.click(issueBtn);

    expect(ws.highlightedBlockIds.value).toContain(floating.id);
    expect(emitted()["focus-block"]?.[0]).toEqual([floating.id]);
  });

  it("renders succeeded output, sorted variables, truncation notice, Outdated badge, and runtime error snapshot (AC-6..AC-9)", async () => {
    const user = userEvent.setup();
    const runMock = vi
      .fn<() => Promise<RunResult>>()
      .mockResolvedValueOnce({
        status: "succeeded",
        python_code: "z = 1\na = 2.5\nprint(a)",
        output: "2.5",
        output_truncated: true,
        truncation_notice: "Output truncated after 1,000 lines.",
        variables: { z: 1, a: 2.5 },
      })
      .mockResolvedValueOnce({
        status: "runtime_error",
        python_code: "print(1)\nx = 1 / 0",
        output: "1",
        output_truncated: false,
        variables: {},
        error: { code: "division_by_zero", message: "Cannot divide by zero." },
      });

    const ws = useEditorWorkspace(makeClient(runMock));
    render(CodeRunPanel, { props: { workspace: ws } });

    await user.click(screen.getByRole("button", { name: /^run$/i }));
    expect(await screen.findByText(/succeeded/i)).toBeInTheDocument();
    expect(screen.getByText(/output truncated$/i)).toBeInTheDocument();
    expect(screen.getByText(/1,000 lines/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/printed output/i)).toHaveTextContent("2.5");

    const rows = within(screen.getByRole("table", { name: /final variables/i })).getAllByRole(
      "row",
    );
    expect(rows[1]?.textContent).toContain("a");
    expect(rows[1]?.textContent).toContain("2.5");
    expect(rows[2]?.textContent).toContain("z");
    expect(rows[2]?.textContent).toContain("1");

    // Editing marks previous result Outdated
    ws.addBlock("start"); // rejected duplicate start -> no edit
    const assign = ws.addBlock("assign")!;
    ws.updateNodeData(assign.id, { name: "x", value: 1 });
    ws.connectPorts(ws.graph.value.nodes[0]!.id, "next", assign.id, "in");
    expect(await screen.findByText(/outdated/i)).toBeInTheDocument();

    // Runtime error preserves executed Python snapshot and partial output
    await user.click(screen.getByRole("button", { name: /^run$/i }));
    expect(await screen.findByText(/runtime error/i)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Cannot divide by zero.");
    expect(screen.getByText(/executed python/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/printed output/i)).toHaveTextContent("1");

    // Clear resets everything
    await user.click(screen.getByRole("button", { name: /^clear$/i }));
    expect(screen.getByText(/run your program to see output and variables/i)).toBeInTheDocument();
  });
});
