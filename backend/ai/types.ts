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
  lastError?: string;
}

export interface PromptResult {
  response: string;
  model: string;
  provider: string;
}

export interface AIProvider {
  readonly id: string;
  getStatus(): ProviderStatus;
  connect(apiKey: string): Promise<ProviderStatus>;
  disconnect(): void;
  refreshModels(): Promise<ProviderStatus>;
  setModelEnabled(modelId: string, enabled: boolean): ProviderStatus;
  generateResponse(prompt: string): Promise<PromptResult>;
}
