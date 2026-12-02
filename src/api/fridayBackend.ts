const BACKEND_BASE_URL =
  import.meta.env.VITE_FRIDAY_BACKEND_URL || "http://127.0.0.1:4321";
const FRONTEND_REQUEST_TIMEOUT_MS = 160_000;

export interface DiscoveredModel {
  id: string;
  name: string;
  displayName: string;
  description: string;
  supportedMethods: string[];
  eligible: boolean;
  enabled: boolean;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

export interface ProviderStatus {
  provider: string;
  connected: boolean;
  models: DiscoveredModel[];
}

export interface PromptResponse {
  prompt: string;
  response: string;
  model: string;
  provider: string;
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND_BASE_URL}${path}`, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(FRONTEND_REQUEST_TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error("FRIDAY backend request timed out while waiting for a response.");
    }
    throw new Error(
      "Cannot reach FRIDAY backend service. Ensure the backend is running.",
    );
  }

  const data = (await res.json().catch(() => null)) as
    | ({ ok?: boolean; error?: string } & T)
    | null;

  if (!res.ok || !data || data.ok === false) {
    throw new Error(data?.error || `Request failed (HTTP ${res.status}).`);
  }

  return data;
}

export function getGeminiStatus(): Promise<ProviderStatus> {
  return requestJson<ProviderStatus>("/api/settings/gemini", {
    method: "GET",
  });
}

export function connectGemini(apiKey: string): Promise<ProviderStatus> {
  return requestJson<ProviderStatus>("/api/settings/gemini", {
    method: "POST",
    body: JSON.stringify({ apiKey }),
  });
}

export function disconnectGemini(): Promise<ProviderStatus> {
  return requestJson<ProviderStatus>("/api/settings/gemini", {
    method: "DELETE",
  });
}

export function refreshGeminiModels(): Promise<ProviderStatus> {
  return requestJson<ProviderStatus>("/api/settings/gemini/models/refresh", {
    method: "POST",
  });
}

export function toggleGeminiModel(
  modelId: string,
  enabled: boolean,
): Promise<ProviderStatus> {
  return requestJson<ProviderStatus>("/api/settings/gemini/models/toggle", {
    method: "PATCH",
    body: JSON.stringify({ modelId, enabled }),
  });
}

export function sendIntelligencePrompt(
  prompt: string,
): Promise<PromptResponse> {
  return requestJson<PromptResponse>("/api/ai/prompt", {
    method: "POST",
    body: JSON.stringify({ prompt }),
  });
}
