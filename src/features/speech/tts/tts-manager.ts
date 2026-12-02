import { emit, listen } from "@tauri-apps/api/event";
import { formatResponseForSpeech } from "./speech-formatter";
import { voiceProvider, type NativeVoice } from "./voice-provider";

const SELECTED_VOICE_STORAGE_KEY = "friday.tts.selectedVoiceId";
const VOICE_CHANGED_EVENT = "friday://tts-voice-changed";

export type SpeechStatus = "idle" | "speaking" | "error" | "unavailable";

export interface TtsState {
  supported: boolean;
  status: SpeechStatus;
  voices: NativeVoice[];
  selectedVoiceId: string | null;
  selectedVoice: NativeVoice | null;
  selectedVoiceMissing: boolean;
  errorMessage: string | null;
}

type TtsListener = (state: TtsState) => void;

export type TtsProgressEvent =
  | { type: "start"; text: string; lang: string }
  | { type: "boundary"; charIndex: number; charLength: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" }
  | { type: "end" }
  | { type: "error"; message: string };

type TtsProgressListener = (event: TtsProgressEvent) => void;

function readSavedVoiceId(): string | null {
  try {
    const raw = localStorage.getItem(SELECTED_VOICE_STORAGE_KEY);
    return raw && raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}

function saveVoiceId(voiceId: string | null): void {
  try {
    if (voiceId) {
      localStorage.setItem(SELECTED_VOICE_STORAGE_KEY, voiceId);
    } else {
      localStorage.removeItem(SELECTED_VOICE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or sandbox access errors
  }
}

function ttsLog(
  level: "debug" | "info" | "warn" | "error",
  event: string,
  details?: Record<string, unknown>,
): void {
  const ts = new Date().toISOString();
  const prefix = `[FRIDAY-TTS-DEBUG] [${ts}] ${event}`;
  if (details) {
    console[level](prefix, details);
  } else {
    console[level](prefix);
  }
}

class TtsManager {
  private readonly listeners = new Set<TtsListener>();
  private readonly progressListeners = new Set<TtsProgressListener>();
  private state: TtsState;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private isIntentionalStop = false;
  private speakTimer: number | null = null;

  constructor() {
    const supported = voiceProvider.isSupported();
    const voices = voiceProvider.getVoices();
    const selectedVoiceId = readSavedVoiceId();

    ttsLog("info", "tts_manager_initialized", {
      supported,
      initialVoiceCount: voices.length,
      hasSavedVoiceId: Boolean(selectedVoiceId),
    });

    this.state = {
      supported,
      status: supported ? "idle" : "unavailable",
      voices,
      selectedVoiceId,
      selectedVoice: this.resolveSelectedVoice(voices, selectedVoiceId),
      selectedVoiceMissing: this.isSelectionMissing(voices, selectedVoiceId),
      errorMessage: supported
        ? null
        : "Native speech synthesis is not supported on this device.",
    };

    if (supported) {
      voiceProvider.subscribeVoicesChanged((updatedVoices) => {
        this.updateVoices(updatedVoices);
      });
    }

    void listen<string | null>(VOICE_CHANGED_EVENT, (event) => {
      const nextId = event.payload ?? null;
      if (nextId !== this.state.selectedVoiceId) {
        this.applySelectedVoiceId(nextId, false);
      }
    }).catch(() => {});
  }

  private resolveSelectedVoice(
    voices: NativeVoice[],
    selectedVoiceId: string | null,
  ): NativeVoice | null {
    if (voices.length === 0) return null;
    if (selectedVoiceId) {
      return voices.find((v) => v.id === selectedVoiceId) ?? null;
    }
    return voices.find((v) => v.isDefault) ?? voices[0] ?? null;
  }

  private isSelectionMissing(
    voices: NativeVoice[],
    selectedVoiceId: string | null,
  ): boolean {
    if (!selectedVoiceId || voices.length === 0) return false;
    return !voices.some((v) => v.id === selectedVoiceId);
  }

  private updateVoices(voices: NativeVoice[]): void {
    const selectedVoice = this.resolveSelectedVoice(
      voices,
      this.state.selectedVoiceId,
    );
    const selectedVoiceMissing = this.isSelectionMissing(
      voices,
      this.state.selectedVoiceId,
    );

    this.setState({
      voices,
      selectedVoice,
      selectedVoiceMissing,
    });
  }

  private setState(partial: Partial<TtsState>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  getState(): TtsState {
    return this.state;
  }

  subscribe(listener: TtsListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeProgress(listener: TtsProgressListener): () => void {
    this.progressListeners.add(listener);
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  private emitProgress(event: TtsProgressEvent): void {
    for (const listener of this.progressListeners) {
      try {
        listener(event);
      } catch (err) {
        ttsLog("error", "progress_listener_threw", {
          eventType: event.type,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  async refreshVoices(): Promise<NativeVoice[]> {
    const voices = await voiceProvider.refreshVoices();
    this.updateVoices(voices);
    return voices;
  }

  selectVoice(voiceId: string | null): void {
    this.applySelectedVoiceId(voiceId, true);
  }

  private applySelectedVoiceId(
    voiceId: string | null,
    broadcast: boolean,
  ): void {
    saveVoiceId(voiceId);
    const voices = voiceProvider.getVoices();
    const resolvedVoices = voices.length > 0 ? voices : this.state.voices;

    this.setState({
      selectedVoiceId: voiceId,
      voices: resolvedVoices,
      selectedVoice: this.resolveSelectedVoice(resolvedVoices, voiceId),
      selectedVoiceMissing: this.isSelectionMissing(resolvedVoices, voiceId),
      errorMessage: null,
      status:
        this.state.status === "error" && this.state.supported
          ? "idle"
          : this.state.status,
    });

    if (broadcast) {
      void emit(VOICE_CHANGED_EVENT, voiceId).catch(() => {});
    }
  }

  isLanguageAvailable(langCode: string): boolean {
    const normalized = langCode.trim().toLowerCase();
    if (!normalized) return false;
    return this.state.voices.some((voice) =>
      voice.lang.toLowerCase().startsWith(normalized),
    );
  }

  stop(reason = "explicit_stop"): void {
    if (!this.state.supported) return;

    if (this.speakTimer !== null) {
      clearTimeout(this.speakTimer);
      this.speakTimer = null;
    }

    const wasActive =
      this.state.status === "speaking" ||
      this.activeUtterance !== null ||
      window.speechSynthesis.speaking ||
      window.speechSynthesis.pending;

    if (!wasActive) {
      return;
    }

    ttsLog("info", "tts_stop_called", { reason });
    this.isIntentionalStop = true;
    this.activeUtterance = null;
    window.speechSynthesis.cancel();

    if (this.state.status === "speaking") {
      this.setState({ status: "idle" });
      this.emitProgress({ type: "stop" });
    }
  }

  async speak(text: string): Promise<boolean> {
    const trimmed = text.trim();
    if (!trimmed) {
      ttsLog("warn", "speak_skipped_empty_text");
      return false;
    }

    ttsLog("info", "speak_requested", { textLength: trimmed.length });

    if (!this.state.supported) {
      ttsLog("error", "speak_failed_unsupported");
      this.setState({
        status: "unavailable",
        errorMessage: "Native speech synthesis is unavailable on this device.",
      });
      return false;
    }

    const voices =
      this.state.voices.length > 0
        ? this.state.voices
        : await this.refreshVoices();

    if (voices.length === 0) {
      ttsLog("error", "speak_failed_no_voices");
      this.setState({
        status: "error",
        errorMessage:
          "No speech voices are installed on this device. Install an OS voice or language pack in Windows Settings.",
      });
      return false;
    }

    if (this.state.selectedVoiceId) {
      const savedVoiceExists = voices.some(
        (v) => v.id === this.state.selectedVoiceId,
      );
      if (!savedVoiceExists) {
        ttsLog("error", "speak_failed_saved_voice_missing", {
          selectedVoiceId: this.state.selectedVoiceId,
        });
        this.setState({
          selectedVoice: null,
          selectedVoiceMissing: true,
          status: "error",
          errorMessage:
            "Your previously selected voice is no longer available. Choose another voice in Settings → Speech & Voice.",
        });
        return false;
      }
    }

    const targetVoice = this.resolveSelectedVoice(
      voices,
      this.state.selectedVoiceId,
    );
    const rawVoice = targetVoice
      ? voiceProvider.getRawVoiceById(targetVoice.id)
      : null;

    ttsLog("debug", "speak_voice_resolved", {
      voiceName: targetVoice?.name ?? "OS Default",
      voiceLang: rawVoice?.lang ?? targetVoice?.lang ?? "",
    });

    const hadActiveSpeech =
      this.state.status === "speaking" ||
      this.activeUtterance !== null ||
      window.speechSynthesis.speaking ||
      window.speechSynthesis.pending;

    if (hadActiveSpeech) {
      this.stop("new_speech_requested");
    }
    this.isIntentionalStop = false;

    return new Promise<boolean>((resolve) => {
      const startUtterance = () => {
        const utterance = new SpeechSynthesisUtterance(trimmed);
        if (rawVoice) {
          utterance.voice = rawVoice;
          utterance.lang = rawVoice.lang;
        }

        this.activeUtterance = utterance;
        this.setState({
          status: "speaking",
          errorMessage: null,
        });

        utterance.onstart = () => {
          ttsLog("info", "utterance_onstart");
        };

        utterance.onboundary = (event) => {
          if (this.activeUtterance !== utterance) return;
          if (event.name === "word" || event.name === "") {
            this.emitProgress({
              type: "boundary",
              charIndex: event.charIndex,
              charLength: event.charLength ?? 0,
            });
          }
        };

        utterance.onpause = () => {
          if (this.activeUtterance === utterance) {
            ttsLog("debug", "utterance_onpause");
            this.emitProgress({ type: "pause" });
          }
        };

        utterance.onresume = () => {
          if (this.activeUtterance === utterance) {
            ttsLog("debug", "utterance_onresume");
            this.emitProgress({ type: "resume" });
          }
        };

        utterance.onend = () => {
          ttsLog("info", "utterance_onend");
          if (this.activeUtterance === utterance) {
            this.activeUtterance = null;
            this.setState({ status: "idle" });
            this.emitProgress({ type: "end" });
          }
          resolve(true);
        };

        utterance.onerror = (event) => {
          const isCancelEvent =
            this.isIntentionalStop ||
            event.error === "canceled" ||
            event.error === "interrupted";

          ttsLog(isCancelEvent ? "debug" : "error", "utterance_onerror", {
            error: event.error,
            isCancelEvent,
          });

          if (this.activeUtterance === utterance) {
            this.activeUtterance = null;
            if (isCancelEvent) {
              this.setState({ status: "idle" });
              this.emitProgress({ type: "stop" });
            } else {
              const message = `Speech playback failed (${event.error || "unknown error"}).`;
              this.setState({
                status: "error",
                errorMessage: message,
              });
              this.emitProgress({ type: "error", message });
            }
          }
          resolve(false);
        };

        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
          window.speechSynthesis.speak(utterance);
          ttsLog("info", "speechSynthesis_speak_called");
          this.emitProgress({
            type: "start",
            text: trimmed,
            lang: rawVoice?.lang ?? "",
          });
        } catch (err) {
          ttsLog("error", "speechSynthesis_speak_threw", {
            error: err instanceof Error ? err.message : String(err),
          });
          this.activeUtterance = null;
          this.setState({
            status: "error",
            errorMessage:
              err instanceof Error
                ? err.message
                : "Failed to start speech playback.",
          });
          resolve(false);
        }
      };

      if (hadActiveSpeech) {
        this.speakTimer = window.setTimeout(() => {
          this.speakTimer = null;
          startUtterance();
        }, 40);
      } else {
        startUtterance();
      }
    });
  }

  async speakResponse(rawResponse: string): Promise<boolean> {
    const formatted = formatResponseForSpeech(rawResponse);
    ttsLog("debug", "speakResponse_formatted", {
      kind: formatted.kind,
      textLength: formatted.text.length,
    });
    if (formatted.kind === "empty" || !formatted.text) {
      return false;
    }
    return this.speak(formatted.text);
  }
}

export const ttsManager = new TtsManager();
