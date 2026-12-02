import fs from "node:fs";
import {
  clearGeminiApiKey,
  getGeminiApiKey,
  MODEL_CATALOGUE_PATH,
  MODEL_PREFERENCES_PATH,
  setGeminiApiKey,
} from "../../../core/config.ts";
import type {
  AIProvider,
  DiscoveredModel,
  PromptResult,
  ProviderStatus,
} from "../../types.ts";
import {
  fetchGeminiModels,
  GeminiApiError,
  generateGeminiContent,
  type GeminiRawModel,
} from "./client.ts";

interface CatalogueEntry {
  id: string;
  name: string;
  displayName: string;
  description: string;
  supportedMethods: string[];
  eligible: boolean;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

type PreferenceMap = Record<string, boolean>;

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath: string, value: unknown): void {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
}

function toCatalogueEntry(raw: GeminiRawModel): CatalogueEntry {
  const supportedMethods = Array.isArray(raw.supportedGenerationMethods)
    ? raw.supportedGenerationMethods
    : [];
  const eligible = supportedMethods.includes("generateContent");
  const shortName = raw.name.replace(/^models\//, "");

  return {
    id: raw.name,
    name: shortName,
    displayName: raw.displayName?.trim() || shortName,
    description: raw.description?.trim() || "",
    supportedMethods,
    eligible,
    inputTokenLimit: raw.inputTokenLimit,
    outputTokenLimit: raw.outputTokenLimit,
  };
}

function pickEnabledModel(models: DiscoveredModel[]): DiscoveredModel | null {
  return models.find((m) => m.eligible && m.enabled) ?? null;
}

export class GeminiProvider implements AIProvider {
  readonly id = "gemini";

  private readCatalogue(): CatalogueEntry[] {
    return readJsonFile<CatalogueEntry[]>(MODEL_CATALOGUE_PATH, []);
  }

  private writeCatalogue(entries: CatalogueEntry[]): void {
    writeJsonFile(MODEL_CATALOGUE_PATH, entries);
  }

  private readPreferences(): PreferenceMap {
    return readJsonFile<PreferenceMap>(MODEL_PREFERENCES_PATH, {});
  }

  private writePreferences(prefs: PreferenceMap): void {
    writeJsonFile(MODEL_PREFERENCES_PATH, prefs);
  }

  private buildMergedModels(
    catalogue: CatalogueEntry[],
    prefs: PreferenceMap,
  ): DiscoveredModel[] {
    return catalogue.map((entry) => ({
      ...entry,
      enabled: entry.eligible ? (prefs[entry.id] ?? false) : false,
    }));
  }

  getStatus(): ProviderStatus {
    const connected = getGeminiApiKey() !== null;
    const catalogue = this.readCatalogue();
    const prefs = this.readPreferences();

    return {
      provider: this.id,
      connected,
      models: connected ? this.buildMergedModels(catalogue, prefs) : [],
    };
  }

  async connect(apiKey: string): Promise<ProviderStatus> {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
      throw new GeminiApiError("API key cannot be empty.", 400);
    }

    const rawModels = await fetchGeminiModels(trimmedKey);
    setGeminiApiKey(trimmedKey);

    return this.persistDiscoveredModels(rawModels);
  }

  disconnect(): void {
    clearGeminiApiKey();
    this.writeCatalogue([]);
  }

  async refreshModels(): Promise<ProviderStatus> {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      throw new GeminiApiError("Gemini API key is not configured.", 400);
    }

    const rawModels = await fetchGeminiModels(apiKey);
    return this.persistDiscoveredModels(rawModels);
  }

  private persistDiscoveredModels(rawModels: GeminiRawModel[]): ProviderStatus {
    const catalogue = rawModels.map(toCatalogueEntry);
    const prefs = this.readPreferences();
    let prefsChanged = false;

    for (const entry of catalogue) {
      if (!(entry.id in prefs)) {
        prefs[entry.id] = false;
        prefsChanged = true;
      }
    }

    this.writeCatalogue(catalogue);
    if (prefsChanged || !fs.existsSync(MODEL_PREFERENCES_PATH)) {
      this.writePreferences(prefs);
    }

    return {
      provider: this.id,
      connected: true,
      models: this.buildMergedModels(catalogue, prefs),
    };
  }

  setModelEnabled(modelId: string, enabled: boolean): ProviderStatus {
    const connected = getGeminiApiKey() !== null;
    const catalogue = this.readCatalogue();
    const target = catalogue.find((m) => m.id === modelId);

    if (!target) {
      throw new GeminiApiError("Model not found in discovered catalogue.", 404);
    }
    if (!target.eligible && enabled) {
      throw new GeminiApiError(
        "This model does not support content generation.",
        400,
      );
    }

    const prefs = this.readPreferences();
    prefs[modelId] = enabled;
    this.writePreferences(prefs);

    return {
      provider: this.id,
      connected,
      models: connected ? this.buildMergedModels(catalogue, prefs) : [],
    };
  }

  async generateResponse(prompt: string): Promise<PromptResult> {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      throw new GeminiApiError(
        "Gemini is not connected. Add your API key in Settings → API Connector.",
        400,
      );
    }

    let catalogue = this.readCatalogue();
    if (catalogue.length === 0) {
      const refreshed = await this.refreshModels();
      catalogue = refreshed.models;
    }

    const prefs = this.readPreferences();
    const models = this.buildMergedModels(catalogue, prefs);
    const selectedModel = pickEnabledModel(models);

    if (!selectedModel) {
      throw new GeminiApiError(
        "No Gemini models enabled. Please enable at least one model in Settings → API Connector.",
        400,
      );
    }

    const response = await generateGeminiContent(
      apiKey,
      selectedModel.id,
      prompt,
    );

    return {
      response,
      model: selectedModel.displayName,
      provider: this.id,
    };
  }
}
