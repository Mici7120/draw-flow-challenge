import { describe, expect, it } from "vitest";
import { previewProgram, quotePythonString, tokenizePythonLine } from "./pythonPreview";
import { MAX_STRING_LITERAL_BYTES, type Graph } from "./programModel";

describe("pythonPreview strings, concat, and http_request parity", () => {
  it("quotes strings identically to Go codegen", () => {
    expect(quotePythonString('Hello "world" \\\n\t\r\x07\x7f café')).toBe(
      '"Hello \\"world\\" \\\\\\n\\t\\r\\x07\\x7f café"',
    );
    expect(quotePythonString("")).toBe('""');
  });

  it("emits valid Python for string, concat, and http_request blocks", () => {
    const graph: Graph = {
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "a1", kind: "assign", data: { name: "greeting" } },
        { id: "c1", kind: "concat", data: { right: 42 } },
        { id: "t1", kind: "string", data: { text: "Score: " } },
        { id: "a2", kind: "assign", data: { name: "r1" } },
        {
          id: "h1",
          kind: "http_request",
          data: { method: "GET", url: "https://example.com/hello.txt" },
        },
        { id: "a3", kind: "assign", data: { name: "r2" } },
        {
          id: "h2",
          kind: "http_request",
          data: { method: "POST", url: "https://example.com/echo" },
        },
        { id: "out", kind: "output", data: {} },
        { id: "v1", kind: "variable", data: { name: "r1" } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "a1", target_port: "in" },
        { id: "e2", source: "t1", source_port: "value", target: "c1", target_port: "left" },
        { id: "e3", source: "c1", source_port: "value", target: "a1", target_port: "value" },
        { id: "e4", source: "a1", source_port: "next", target: "a2", target_port: "in" },
        { id: "e5", source: "h1", source_port: "value", target: "a2", target_port: "value" },
        { id: "e6", source: "a2", source_port: "next", target: "a3", target_port: "in" },
        { id: "e7", source: "h2", source_port: "value", target: "a3", target_port: "value" },
        { id: "e8", source: "a3", source_port: "next", target: "out", target_port: "in" },
        { id: "e9", source: "v1", source_port: "value", target: "out", target_port: "value" },
      ],
    };

    const res = previewProgram(graph);
    expect(res.status).toBe("valid");
    expect(res.code).toBe(
      [
        'greeting = str("Score: ") + str(42)',
        'r1 = http_get("https://example.com/hello.txt")',
        'r2 = http_post("https://example.com/echo", "")',
        "print(r1)",
      ].join("\n"),
    );
  });

  it("rejects reserved names str, http_get, http_post, invalid method, blank URL, and GET body", () => {
    for (const bad of ["str", "http_get", "http_post"]) {
      const res = previewProgram({
        nodes: [
          { id: "s", kind: "start", data: {} },
          { id: "a", kind: "assign", data: { name: bad, value: 1 } },
        ],
        edges: [{ id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" }],
      });
      expect(res.status).toBe("invalid");
      expect(res.issues[0]?.code).toBe("invalid_identifier");
    }

    const oversized = previewProgram({
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "a", kind: "assign", data: { name: "x" } },
        { id: "t", kind: "string", data: { text: "a".repeat(MAX_STRING_LITERAL_BYTES + 1) } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" },
        { id: "e2", source: "t", source_port: "value", target: "a", target_port: "value" },
      ],
    });
    expect(oversized.status).toBe("invalid");
    expect(oversized.issues[0]?.code).toBe("string_too_long");

    const badGet = previewProgram({
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "a", kind: "assign", data: { name: "r" } },
        { id: "h", kind: "http_request", data: { method: "DELETE", url: "   " } },
        { id: "b", kind: "string", data: { text: "body" } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "a", target_port: "in" },
        { id: "e2", source: "h", source_port: "value", target: "a", target_port: "value" },
        { id: "e3", source: "b", source_port: "value", target: "h", target_port: "body" },
      ],
    });
    expect(badGet.status).toBe("invalid");
    expect(badGet.issues.map((i) => i.code)).toContain("invalid_method");
    expect(badGet.issues.map((i) => i.code)).toContain("missing_input");

    const forStr = previewProgram({
      nodes: [
        { id: "s", kind: "start", data: {} },
        { id: "f", kind: "for", data: { name: "i", to: 5 } },
        { id: "t", kind: "string", data: { text: "1" } },
      ],
      edges: [
        { id: "e1", source: "s", source_port: "next", target: "f", target_port: "in" },
        { id: "e2", source: "t", source_port: "value", target: "f", target_port: "from" },
      ],
    });
    expect(forStr.status).toBe("invalid");
    expect(forStr.issues[0]?.code).toBe("non_integer_bound");
  });

  it("tokenizes string literals and new builtins properly", () => {
    const tokens = tokenizePythonLine('resp = http_get("https://a.com/\\"x\\"")');
    expect(tokens.find((t) => t.kind === "builtin")?.text).toBe("http_get");
    expect(tokens.find((t) => t.kind === "string")?.text).toBe('"https://a.com/\\"x\\""');

    const concatTokens = tokenizePythonLine('msg = str("hi") + str(1)');
    expect(concatTokens.filter((t) => t.kind === "builtin").map((t) => t.text)).toEqual([
      "str",
      "str",
    ]);
  });
});
