export interface FormattedSpeech {
  text: string;
  kind: "normal" | "code" | "summary" | "empty";
}

const MAX_SPEECH_CHARS = 320;
const MAX_SUMMARY_SENTENCES = 3;

const CODE_LINE_PATTERNS = [
  /^\s*(import|export|const|let|var|function|class|interface|type|return|async|await)\b/,
  /^\s*(def|class|from|import|if|elif|else|for|while|try|except)\b.*:\s*$/,
  /^\s*(fn|pub|let|mut|struct|impl|use|mod)\b/,
  /[;{}]\s*$/,
  /=>/,
];

function containsFencedCodeBlock(raw: string): boolean {
  return /```[\s\S]*?```/.test(raw);
}

function isPredominantlyCode(raw: string): boolean {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return false;

  let codeLikeCount = 0;
  for (const line of lines) {
    if (CODE_LINE_PATTERNS.some((pattern) => pattern.test(line))) {
      codeLikeCount += 1;
    }
  }

  return codeLikeCount >= 2 && codeLikeCount / lines.length >= 0.45;
}

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*_]{3,}\s*$/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function summarizeForSpeech(cleanText: string): string {
  const sentences = cleanText
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (sentences.length > 1) {
    let combined = "";
    let count = 0;
    for (const sentence of sentences) {
      const candidate = combined ? `${combined} ${sentence}` : sentence;
      if (candidate.length > MAX_SPEECH_CHARS && combined.length > 0) {
        break;
      }
      combined = candidate;
      count += 1;
      if (count >= MAX_SUMMARY_SENTENCES) break;
    }
    if (combined.length > 0) {
      return combined;
    }
  }

  const sliced = cleanText.slice(0, MAX_SPEECH_CHARS);
  const lastSpace = sliced.lastIndexOf(" ");
  const bounded = lastSpace > 120 ? sliced.slice(0, lastSpace) : sliced;
  return `${bounded.trim()}...`;
}

export function formatResponseForSpeech(rawResponse: string): FormattedSpeech {
  const trimmed = rawResponse.trim();
  if (!trimmed) {
    return { text: "", kind: "empty" };
  }

  if (containsFencedCodeBlock(trimmed) || isPredominantlyCode(trimmed)) {
    return {
      text: "Your code is ready.",
      kind: "code",
    };
  }

  const cleaned = stripMarkdownForSpeech(trimmed);
  if (!cleaned) {
    return { text: "", kind: "empty" };
  }

  if (cleaned.length > MAX_SPEECH_CHARS) {
    return {
      text: summarizeForSpeech(cleaned),
      kind: "summary",
    };
  }

  return {
    text: cleaned,
    kind: "normal",
  };
}
