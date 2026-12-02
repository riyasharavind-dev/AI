import { GeminiProvider } from "../ai/providers/gemini/service.ts";
import type { AIProvider, PromptResult, ProviderStatus } from "../ai/types.ts";

class IntelligenceService {
  private readonly activeProvider: AIProvider;

  constructor(provider: AIProvider) {
    this.activeProvider = provider;
  }

  getProviderStatus(): ProviderStatus {
    return this.activeProvider.getStatus();
  }

  async connectProvider(apiKey: string): Promise<ProviderStatus> {
    return this.activeProvider.connect(apiKey);
  }

  disconnectProvider(): ProviderStatus {
    this.activeProvider.disconnect();
    return this.activeProvider.getStatus();
  }

  async refreshModels(): Promise<ProviderStatus> {
    return this.activeProvider.refreshModels();
  }

  setModelEnabled(modelId: string, enabled: boolean): ProviderStatus {
    return this.activeProvider.setModelEnabled(modelId, enabled);
  }

  async processPrompt(prompt: string): Promise<PromptResult> {
    const trimmed = prompt.trim();
    if (!trimmed) {
      throw new Error("Prompt cannot be empty.");
    }
    return this.activeProvider.generateResponse(trimmed);
  }
}

export const intelligenceService = new IntelligenceService(
  new GeminiProvider(),
);
