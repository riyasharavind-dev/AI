import type { IncomingMessage, ServerResponse } from "node:http";
import { GeminiApiError } from "../ai/providers/gemini/client.ts";
import { intelligenceService } from "../core/intelligence.ts";
import type {
  ConnectGeminiPayload,
  PromptRequestPayload,
  ToggleModelPayload,
} from "./types.ts";

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return {} as T;
  }
  return JSON.parse(raw) as T;
}

function handleRouteError(res: ServerResponse, err: unknown): void {
  if (err instanceof GeminiApiError) {
    sendJson(res, err.statusCode, { ok: false, error: err.message });
    return;
  }
  if (err instanceof SyntaxError) {
    sendJson(res, 400, { ok: false, error: "Invalid JSON request body." });
    return;
  }
  const message =
    err instanceof Error ? err.message : "Unexpected backend error.";
  sendJson(res, 500, { ok: false, error: message });
}

export async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const method = req.method ?? "GET";
  const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;

  try {
    if (method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, { ok: true, service: "friday-backend" });
      return;
    }

    if (method === "GET" && pathname === "/api/settings/gemini") {
      const status = intelligenceService.getProviderStatus();
      sendJson(res, 200, { ok: true, ...status });
      return;
    }

    if (method === "POST" && pathname === "/api/settings/gemini") {
      const body = await readJsonBody<ConnectGeminiPayload>(req);
      const status = await intelligenceService.connectProvider(
        body.apiKey ?? "",
      );
      sendJson(res, 200, { ok: true, ...status });
      return;
    }

    if (method === "DELETE" && pathname === "/api/settings/gemini") {
      const status = intelligenceService.disconnectProvider();
      sendJson(res, 200, { ok: true, ...status });
      return;
    }

    if (
      method === "POST" &&
      pathname === "/api/settings/gemini/models/refresh"
    ) {
      const status = await intelligenceService.refreshModels();
      sendJson(res, 200, { ok: true, ...status });
      return;
    }

    if (
      method === "PATCH" &&
      pathname === "/api/settings/gemini/models/toggle"
    ) {
      const body = await readJsonBody<ToggleModelPayload>(req);
      const status = intelligenceService.setModelEnabled(
        body.modelId ?? "",
        Boolean(body.enabled),
      );
      sendJson(res, 200, { ok: true, ...status });
      return;
    }

    if (method === "POST" && pathname === "/api/ai/prompt") {
      const body = await readJsonBody<PromptRequestPayload>(req);
      const result = await intelligenceService.processPrompt(body.prompt ?? "");
      sendJson(res, 200, {
        ok: true,
        prompt: body.prompt.trim(),
        response: result.response,
        model: result.model,
        provider: result.provider,
      });
      return;
    }

    sendJson(res, 404, { ok: false, error: "Endpoint not found." });
  } catch (err) {
    handleRouteError(res, err);
  }
}
