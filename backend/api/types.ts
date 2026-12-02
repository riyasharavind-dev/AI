import type { DiscoveredModel } from "../ai/types.ts";

export interface ApiErrorResponse {
  ok: false;
  error: string;
}

export interface ProviderStatusResponse {
  ok: true;
  provider: string;
  connected: boolean;
  models: DiscoveredModel[];
}

export interface PromptRequestPayload {
  prompt: string;
}

export interface PromptResponsePayload {
  ok: true;
  prompt: string;
  response: string;
  model: string;
  provider: string;
}

export interface ConnectGeminiPayload {
  apiKey: string;
}

export interface ToggleModelPayload {
  modelId: string;
  enabled: boolean;
}
