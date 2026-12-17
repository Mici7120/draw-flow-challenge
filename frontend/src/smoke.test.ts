import { render, screen } from "@testing-library/vue";
import Drawflow from "drawflow";
import { describe, expect, it } from "vitest";
import App from "./App.vue";

describe("frontend scaffold smoke test", () => {
  it("renders the Vue app heading and instantiates Drawflow cleanly", () => {
    render(App);
    expect(
      screen.getByRole("heading", { level: 1, name: /drawflow visual program editor/i }),
    ).toBeInTheDocument();

    const container = document.createElement("div");
    document.body.appendChild(container);
    const editor = new Drawflow(container);
    editor.start();
    expect(editor.export().drawflow.Home.data).toEqual({});
    container.remove();
  });
});
