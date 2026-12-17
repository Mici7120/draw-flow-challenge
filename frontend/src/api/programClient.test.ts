import { describe, expect, it, vi } from "vitest";
import { createStarterGraph } from "../domain/programModel";
import { ClientError, createHttpProgramClient } from "./programClient";

function jsonResponse(body: unknown, status = 200, contentType = "application/json"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": contentType },
  });
}

describe("HttpProgramClient", () => {
  it("lists saved programs via GET /api/v1/programs", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        programs: [
          {
            id: "prog-2",
            name: "Second",
            created_at: "2026-12-17T10:00:00Z",
            updated_at: "2026-12-17T12:00:00Z",
          },
          {
            id: "prog-1",
            name: "First",
            created_at: "2026-12-17T09:00:00Z",
            updated_at: "2026-12-17T11:00:00Z",
          },
        ],
      }),
    );

    const client = createHttpProgramClient("http://localhost:8080/", fetchMock);
    const list = await client.listPrograms();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/programs",
      expect.objectContaining({ method: "GET" }),
    );
    expect(list).toHaveLength(2);
    expect(list[0]?.id).toBe("prog-2");
  });

  it("gets, creates, and updates programs with exact Sub-spec 1 REST payloads", async () => {
    const graph = createStarterGraph();
    const program = {
      id: "prog/with space",
      name: "Sum Demo",
      graph,
      created_at: "2026-12-17T10:00:00Z",
      updated_at: "2026-12-17T10:05:00Z",
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(program, 201))
      .mockResolvedValueOnce(jsonResponse(program, 200))
      .mockResolvedValueOnce(jsonResponse({ ...program, name: "Sum Demo v2" }, 200));

    const client = createHttpProgramClient("", fetchMock);

    const created = await client.createProgram("Sum Demo", graph);
    expect(created.id).toBe("prog/with space");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/v1/programs",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "Sum Demo", graph }),
      }),
    );

    const loaded = await client.getProgram("prog/with space");
    expect(loaded).toEqual(program);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/programs/prog%2Fwith%20space",
      expect.objectContaining({ method: "GET" }),
    );

    const updated = await client.updateProgram("prog/with space", "Sum Demo v2", graph);
    expect(updated.name).toBe("Sum Demo v2");
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/v1/programs/prog%2Fwith%20space",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ name: "Sum Demo v2", graph }),
      }),
    );
  });

  it("rejects blank or dot-segment program identifiers before issuing HTTP calls", async () => {
    const graph = createStarterGraph();
    const fetchMock = vi.fn();
    const client = createHttpProgramClient("", fetchMock);

    for (const badId of ["", "   ", ".", ".."]) {
      await expect(client.getProgram(badId)).rejects.toMatchObject({
        kind: "validation",
        code: "invalid_id",
      });
      await expect(client.updateProgram(badId, "Demo", graph)).rejects.toMatchObject({
        kind: "validation",
        code: "invalid_id",
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps 404, 400, 422, JSON/text 500, invalid 200 JSON, and network errors safely", async () => {
    const graph = createStarterGraph();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "not_found", message: "program not found" } },
          404,
          "Application/JSON; charset=utf-8",
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: "validation_failed",
              message: "program name must not be blank",
              details: [{ code: "invalid_name", message: "program name must not be blank" }],
            },
          },
          422,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: "validation_failed",
              message: "goroutine 1: failed at /opt/app/handler.go:99",
              details: [{ code: "bad_field", message: "line1\n/tmp/secret/trace" }],
            },
          },
          422,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: "invalid_request", message: "bad json" } }, 400),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: "internal_error",
              message: "dgraph dial tcp 127.0.0.1:9080 failed",
              details: [{ code: "internal", message: "/var/lib/dgraph/p" }],
            },
          },
          500,
        ),
      )
      .mockResolvedValueOnce(
        new Response("panic: runtime error at /home/antigravity/backend/main.go:42", {
          status: 500,
          headers: { "Content-Type": "text/plain" },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(null, 200))
      .mockResolvedValueOnce(new Response("not-json", { status: 200 }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch /etc/hosts"));

    const client = createHttpProgramClient("", fetchMock);

    await expect(client.getProgram("missing")).rejects.toMatchObject({
      name: "ClientError",
      kind: "not_found",
      code: "not_found",
      status: 404,
    });

    await expect(client.createProgram("", graph)).rejects.toMatchObject({
      kind: "validation",
      code: "validation_failed",
      status: 422,
      details: [{ code: "invalid_name", message: "program name must not be blank" }],
    });

    // Unsafe 422 message and details[].message are sanitized
    try {
      await client.createProgram("bad", graph);
      expect.unreachable("should have thrown sanitized 422 ClientError");
    } catch (err) {
      const ce = err as ClientError;
      expect(ce.kind).toBe("validation");
      expect(ce.message).not.toContain("/opt/app");
      expect(ce.message).not.toContain("goroutine");
      expect(ce.details?.[0]?.message).toBe("Invalid input.");
    }

    await expect(client.updateProgram("p1", "Bad", graph)).rejects.toMatchObject({
      kind: "validation",
      code: "invalid_request",
      status: 400,
    });

    // JSON 500 masks message AND omits details
    try {
      await client.listPrograms();
      expect.unreachable("should have thrown JSON 500 ClientError");
    } catch (err) {
      const ce = err as ClientError;
      expect(ce.kind).toBe("server");
      expect(ce.status).toBe(500);
      expect(ce.details).toBeUndefined();
      expect(ce.message).not.toContain("dgraph");
    }

    // Plain-text 500 masks panic & host path
    try {
      await client.listPrograms();
      expect.unreachable("should have thrown text 500 ClientError");
    } catch (err) {
      const ce = err as ClientError;
      expect(ce.kind).toBe("server");
      expect(ce.message).not.toContain("/home/antigravity");
      expect(ce.message).not.toContain("panic:");
    }

    // 200 OK returning null or malformed JSON throws normalized ClientError
    await expect(client.listPrograms()).rejects.toMatchObject({
      kind: "server",
      code: "invalid_response",
    });
    await expect(client.listPrograms()).rejects.toMatchObject({
      kind: "server",
      code: "invalid_response",
    });

    // Network rejection throws normalized network ClientError without leaking raw message
    try {
      await client.listPrograms();
      expect.unreachable("should have thrown network ClientError");
    } catch (err) {
      expect(err).toBeInstanceOf(ClientError);
      const ce = err as ClientError;
      expect(ce.kind).toBe("network");
      expect(ce.message).not.toContain("/etc/hosts");
    }
  });
});
