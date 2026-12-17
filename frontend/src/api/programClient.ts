import type { Graph, Program, ProgramSummary, ValidationIssue } from "../domain/programModel";

export type ClientErrorKind = "validation" | "not_found" | "network" | "server";

export class ClientError extends Error {
  readonly kind: ClientErrorKind;
  readonly code: string;
  readonly status?: number;
  readonly details?: ValidationIssue[];

  constructor(opts: {
    kind: ClientErrorKind;
    code: string;
    message: string;
    status?: number;
    details?: ValidationIssue[];
  }) {
    super(opts.message);
    this.name = "ClientError";
    this.kind = opts.kind;
    this.code = opts.code;
    this.status = opts.status;
    this.details = opts.details;
  }
}

export interface ProgramApiClient {
  listPrograms(): Promise<ProgramSummary[]>;
  getProgram(id: string): Promise<Program>;
  createProgram(name: string, graph: Graph): Promise<Program>;
  updateProgram(id: string, name: string, graph: Graph): Promise<Program>;
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

interface ApiErrorPayload {
  error?: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSafeUserMessage(msg: string): boolean {
  if (msg.trim() === "" || msg.length > 300) {
    return false;
  }
  if (/[\r\n]/.test(msg)) {
    return false;
  }
  if (/^\s*(?:<!doctype|<html|[[{])/i.test(msg)) {
    return false;
  }
  // Never surface stack traces or host paths to learners.
  return !/(panic:|traceback|goroutine\s+\d+|\bat\s+\S+\s*\([^)]+:\d+|\/(home|usr|etc|var|tmp|opt|app|root|Users)\/|[a-z]:\\)/i.test(
    msg,
  );
}

function parseValidationDetails(raw: unknown): ValidationIssue[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const issues: ValidationIssue[] = [];
  for (const item of raw) {
    if (!isRecord(item)) {
      continue;
    }
    const code = typeof item.code === "string" && item.code ? item.code : "validation_error";
    const rawMsg = typeof item.message === "string" ? item.message : "";
    const message = isSafeUserMessage(rawMsg) ? rawMsg : "Invalid input.";
    const blockId = typeof item.block_id === "string" ? item.block_id : undefined;
    issues.push(blockId ? { block_id: blockId, code, message } : { code, message });
  }
  return issues.length > 0 ? issues : undefined;
}

function assertValidProgramId(id: string): string {
  const trimmed = id.trim();
  if (trimmed === "" || trimmed === "." || trimmed === "..") {
    throw new ClientError({
      kind: "validation",
      code: "invalid_id",
      message: "Invalid program identifier.",
    });
  }
  return id;
}

function fallbackMessageForStatus(status: number): {
  kind: ClientErrorKind;
  code: string;
  message: string;
} {
  if (status === 404) {
    return {
      kind: "not_found",
      code: "not_found",
      message: "That saved program could not be found.",
    };
  }
  if (status === 400 || status === 422) {
    return {
      kind: "validation",
      code: status === 400 ? "invalid_request" : "validation_failed",
      message: "The program could not be saved because some input is invalid.",
    };
  }
  return {
    kind: "server",
    code: "server_error",
    message: "The program service ran into an unexpected problem. Please try again.",
  };
}

async function parseErrorResponse(res: Response): Promise<ClientError> {
  const fallback = fallbackMessageForStatus(res.status);
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("application/json")) {
    try {
      const parsed: unknown = await res.json();
      if (isRecord(parsed) && isRecord((parsed as ApiErrorPayload).error)) {
        const errObj = (parsed as ApiErrorPayload).error!;
        const code = typeof errObj.code === "string" && errObj.code ? errObj.code : fallback.code;
        const rawMsg = typeof errObj.message === "string" ? errObj.message : "";
        const message = res.status >= 500 || !isSafeUserMessage(rawMsg) ? fallback.message : rawMsg;
        const details = res.status >= 500 ? undefined : parseValidationDetails(errObj.details);
        return new ClientError({
          kind: fallback.kind,
          code,
          message,
          status: res.status,
          details,
        });
      }
    } catch {
      // Malformed JSON error body falls back to generic safe message below.
    }
  }
  return new ClientError({
    kind: fallback.kind,
    code: fallback.code,
    message: fallback.message,
    status: res.status,
  });
}

export class HttpProgramClient implements ProgramApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;

  constructor(baseUrl = "", fetchImpl?: FetchLike) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.fetchImpl = fetchImpl ?? ((input, init) => fetch(input, init));
  }

  private async requestJsonObject<T extends object>(path: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          Accept: "application/json",
          ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(init.headers ?? {}),
        },
      });
    } catch {
      throw new ClientError({
        kind: "network",
        code: "network_error",
        message: "Unable to reach the program service. Check your connection and try again.",
      });
    }

    if (!response.ok) {
      throw await parseErrorResponse(response);
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new ClientError({
        kind: "server",
        code: "invalid_response",
        message: "Received an unreadable response from the program service.",
        status: response.status,
      });
    }

    if (!isRecord(parsed)) {
      throw new ClientError({
        kind: "server",
        code: "invalid_response",
        message: "Received an unreadable response from the program service.",
        status: response.status,
      });
    }

    return parsed as unknown as T;
  }

  async listPrograms(): Promise<ProgramSummary[]> {
    const payload = await this.requestJsonObject<{ programs?: ProgramSummary[] }>(
      "/api/v1/programs",
      { method: "GET" },
    );
    return Array.isArray(payload.programs) ? payload.programs : [];
  }

  async getProgram(id: string): Promise<Program> {
    const validId = assertValidProgramId(id);
    return this.requestJsonObject<Program>(`/api/v1/programs/${encodeURIComponent(validId)}`, {
      method: "GET",
    });
  }

  async createProgram(name: string, graph: Graph): Promise<Program> {
    return this.requestJsonObject<Program>("/api/v1/programs", {
      method: "POST",
      body: JSON.stringify({ name, graph }),
    });
  }

  async updateProgram(id: string, name: string, graph: Graph): Promise<Program> {
    const validId = assertValidProgramId(id);
    return this.requestJsonObject<Program>(`/api/v1/programs/${encodeURIComponent(validId)}`, {
      method: "PUT",
      body: JSON.stringify({ name, graph }),
    });
  }
}

export function createHttpProgramClient(baseUrl?: string, fetchImpl?: FetchLike): ProgramApiClient {
  const resolvedBase =
    baseUrl !== undefined
      ? baseUrl
      : typeof import.meta !== "undefined" && typeof import.meta.env?.VITE_API_BASE_URL === "string"
        ? import.meta.env.VITE_API_BASE_URL
        : "";
  return new HttpProgramClient(resolvedBase, fetchImpl);
}
