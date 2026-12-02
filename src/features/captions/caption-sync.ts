export interface CaptionWordToken {
  text: string;
  start: number;
  end: number;
}

export interface CaptionPhrase {
  text: string;
  start: number;
  end: number;
  tokens: CaptionWordToken[];
}

export interface SyncPosition {
  phraseIndex: number;
  wordIndex: number;
}

const DEFAULT_MAX_PHRASE_CHARS = 60;

export function tokenizeCaptionText(
  text: string,
  baseOffset = 0,
): CaptionWordToken[] {
  const tokens: CaptionWordToken[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    tokens.push({
      text: match[0],
      start: baseOffset + match.index,
      end: baseOffset + match.index + match[0].length,
    });
  }

  return tokens;
}

function splitLongSegment(
  segment: string,
  baseOffset: number,
  maxChars: number,
): CaptionPhrase[] {
  const tokens = tokenizeCaptionText(segment, baseOffset);
  if (tokens.length === 0) return [];

  const phrases: CaptionPhrase[] = [];
  let bucket: CaptionWordToken[] = [];

  const flushBucket = () => {
    if (bucket.length === 0) return;
    const first = bucket[0];
    const last = bucket[bucket.length - 1];
    phrases.push({
      text: bucket.map((t) => t.text).join(" "),
      start: first.start,
      end: last.end,
      tokens: bucket,
    });
    bucket = [];
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const currentLen =
      bucket.length === 0 ? 0 : token.end - bucket[0].start;

    if (bucket.length > 0 && currentLen > maxChars) {
      flushBucket();
    }

    bucket.push(token);

    const endsWithClausePunctuation = /[,;:—–]$/.test(token.text);
    const nextToken = tokens[i + 1];
    if (
      endsWithClausePunctuation &&
      nextToken &&
      bucket.length >= 2 &&
      nextToken.end - bucket[0].start > maxChars * 0.65
    ) {
      flushBucket();
    }
  }

  flushBucket();
  return phrases;
}

export function segmentCaptionPhrases(
  text: string,
  maxChars = DEFAULT_MAX_PHRASE_CHARS,
): CaptionPhrase[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const sentences: { text: string; offset: number }[] = [];
  const sentenceRegex = /[^.!?।]+(?:[.!?।]+(?=\s|$)|$)/g;
  let match: RegExpExecArray | null;

  while ((match = sentenceRegex.exec(text)) !== null) {
    const raw = match[0];
    const leadingSpaces = raw.length - raw.trimStart().length;
    const cleaned = raw.trim();
    if (cleaned.length > 0) {
      sentences.push({
        text: cleaned,
        offset: match.index + leadingSpaces,
      });
    }
  }

  if (sentences.length === 0) {
    return splitLongSegment(trimmed, text.indexOf(trimmed), maxChars);
  }

  const phrases: CaptionPhrase[] = [];
  for (const sentence of sentences) {
    if (sentence.text.length <= maxChars) {
      const tokens = tokenizeCaptionText(sentence.text, sentence.offset);
      if (tokens.length > 0) {
        phrases.push({
          text: sentence.text,
          start: tokens[0].start,
          end: tokens[tokens.length - 1].end,
          tokens,
        });
      }
    } else {
      phrases.push(...splitLongSegment(sentence.text, sentence.offset, maxChars));
    }
  }

  return phrases;
}

function estimateWordDurationMs(word: string): number {
  const base = Math.max(190, Math.min(620, word.length * 62));
  if (/[.!?।]$/.test(word)) return base + 220;
  if (/[,;:]$/.test(word)) return base + 110;
  return base;
}

export class CaptionSynchronizer {
  private phrases: CaptionPhrase[] = [];
  private phraseIndex = -1;
  private wordIndex = -1;
  private mode: "idle" | "boundary" | "fallback" = "idle";
  private paused = false;
  private boundaryWaitTimer: number | null = null;
  private fallbackTimer: number | null = null;
  private onChange: ((pos: SyncPosition) => void) | null = null;

  start(
    text: string,
    onChange: (pos: SyncPosition) => void,
    maxPhraseChars = DEFAULT_MAX_PHRASE_CHARS,
  ): CaptionPhrase[] {
    this.stop();
    this.phrases = segmentCaptionPhrases(text, maxPhraseChars);
    this.onChange = onChange;
    this.paused = false;

    if (this.phrases.length === 0) {
      this.phraseIndex = -1;
      this.wordIndex = -1;
      return this.phrases;
    }

    this.phraseIndex = 0;
    this.wordIndex = 0;
    this.onChange({ phraseIndex: 0, wordIndex: 0 });

    // Wait briefly for native TTS onboundary events; only fall back if unavailable
    this.boundaryWaitTimer = window.setTimeout(() => {
      this.boundaryWaitTimer = null;
      if (this.mode === "idle" && !this.paused) {
        this.mode = "fallback";
        this.scheduleNextFallbackStep();
      }
    }, 360);

    return this.phrases;
  }

  handleBoundary(charIndex: number): void {
    if (this.phrases.length === 0) return;

    if (this.boundaryWaitTimer !== null) {
      clearTimeout(this.boundaryWaitTimer);
      this.boundaryWaitTimer = null;
    }
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.mode = "boundary";

    let matchedPhrase = -1;
    let matchedWord = -1;

    for (let p = 0; p < this.phrases.length; p++) {
      const phrase = this.phrases[p];
      if (charIndex <= phrase.end || p === this.phrases.length - 1) {
        matchedPhrase = p;
        for (let w = 0; w < phrase.tokens.length; w++) {
          const token = phrase.tokens[w];
          if (charIndex >= token.start && charIndex < token.end) {
            matchedWord = w;
            break;
          }
          if (token.start > charIndex) {
            matchedWord = w;
            break;
          }
        }
        if (matchedWord === -1) {
          matchedWord = Math.max(0, phrase.tokens.length - 1);
        }
        break;
      }
    }

    if (
      matchedPhrase !== -1 &&
      (matchedPhrase !== this.phraseIndex || matchedWord !== this.wordIndex)
    ) {
      this.phraseIndex = matchedPhrase;
      this.wordIndex = matchedWord;
      this.onChange?.({
        phraseIndex: matchedPhrase,
        wordIndex: matchedWord,
      });
    }
  }

  pause(): void {
    this.paused = true;
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (this.mode === "fallback") {
      this.scheduleNextFallbackStep();
    }
  }

  stop(): void {
    if (this.boundaryWaitTimer !== null) {
      clearTimeout(this.boundaryWaitTimer);
      this.boundaryWaitTimer = null;
    }
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.mode = "idle";
    this.paused = false;
    this.phrases = [];
    this.phraseIndex = -1;
    this.wordIndex = -1;
    this.onChange = null;
  }

  private scheduleNextFallbackStep(): void {
    if (this.paused || this.mode !== "fallback") return;
    const currentPhrase = this.phrases[this.phraseIndex];
    if (!currentPhrase) return;

    const currentWord = currentPhrase.tokens[this.wordIndex]?.text ?? "";
    const delay = estimateWordDurationMs(currentWord);

    this.fallbackTimer = window.setTimeout(() => {
      this.fallbackTimer = null;
      if (this.paused || this.mode !== "fallback") return;

      const phrase = this.phrases[this.phraseIndex];
      if (!phrase) return;

      if (this.wordIndex < phrase.tokens.length - 1) {
        this.wordIndex += 1;
        this.onChange?.({
          phraseIndex: this.phraseIndex,
          wordIndex: this.wordIndex,
        });
        this.scheduleNextFallbackStep();
      } else if (this.phraseIndex < this.phrases.length - 1) {
        this.phraseIndex += 1;
        this.wordIndex = 0;
        this.onChange?.({
          phraseIndex: this.phraseIndex,
          wordIndex: this.wordIndex,
        });
        this.scheduleNextFallbackStep();
      }
    }, delay);
  }
}
