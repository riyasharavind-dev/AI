import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
export const ENV_FILE_PATH = path.join(PROJECT_ROOT, ".env");
export const MODEL_CATALOGUE_PATH = path.join(
  PROJECT_ROOT,
  ".friday-model-catalogue.json",
);
export const MODEL_PREFERENCES_PATH = path.join(
  PROJECT_ROOT,
  ".friday-model-preferences.json",
);

export const BACKEND_HOST = process.env.FRIDAY_BACKEND_HOST || "127.0.0.1";
export const BACKEND_PORT = Number(process.env.FRIDAY_BACKEND_PORT || 4321);

function parseEnvValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function readEnvVariable(key: string): string | null {
  if (fs.existsSync(ENV_FILE_PATH)) {
    const content = fs.readFileSync(ENV_FILE_PATH, "utf8");
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIndex = line.indexOf("=");
      if (eqIndex === -1) continue;
      const currentKey = line.slice(0, eqIndex).trim();
      if (currentKey === key) {
        const value = parseEnvValue(line.slice(eqIndex + 1));
        return value.length > 0 ? value : null;
      }
    }
  }

  const fromProcess = process.env[key]?.trim();
  return fromProcess && fromProcess.length > 0 ? fromProcess : null;
}

export function writeEnvVariable(key: string, value: string): void {
  const sanitized = value.replace(/[\r\n]/g, "").trim();
  const entry = `${key}=${sanitized}`;

  if (!fs.existsSync(ENV_FILE_PATH)) {
    fs.writeFileSync(ENV_FILE_PATH, `${entry}\n`, "utf8");
    return;
  }

  const content = fs.readFileSync(ENV_FILE_PATH, "utf8");
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  let updated = false;

  const nextLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return line;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) return line;
    const currentKey = line.slice(0, eqIndex).trim();
    if (currentKey === key) {
      updated = true;
      return entry;
    }
    return line;
  });

  if (!updated) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] === "") {
      nextLines[nextLines.length - 1] = entry;
      nextLines.push("");
    } else {
      nextLines.push(entry);
    }
  }

  fs.writeFileSync(ENV_FILE_PATH, nextLines.join(eol), "utf8");
}

export function getGeminiApiKey(): string | null {
  return readEnvVariable("GEMINI_API_KEY");
}

export function setGeminiApiKey(apiKey: string): void {
  writeEnvVariable("GEMINI_API_KEY", apiKey);
}

export function clearGeminiApiKey(): void {
  writeEnvVariable("GEMINI_API_KEY", "");
}

function readPositiveIntEnv(key: string, fallback: number): number {
  const raw = readEnvVariable(key);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getGeminiDiscoveryTimeoutMs(): number {
  return readPositiveIntEnv("GEMINI_DISCOVERY_TIMEOUT_MS", 20_000);
}

export function getGeminiGenerateTimeoutMs(): number {
  return readPositiveIntEnv("GEMINI_TIMEOUT_MS", 45_000);
}
