import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { ttsManager } from "../speech";
import { captionLog } from "./caption-debug";
import { captionSettings, type CaptionPreferences } from "./caption-settings";
import {
  CaptionSynchronizer,
  segmentCaptionPhrases,
  type CaptionPhrase,
  type CaptionWordToken,
} from "./caption-sync";

export const CAPTION_STATE_EVENT = "friday://caption-state";
export const CAPTION_READY_EVENT = "friday://captions-ready";
export const CAPTION_PREVIEW_COMMAND_EVENT = "friday://caption-preview-command";
const COMPLETION_HIDE_DELAY_MS = 2200;
const PREVIEW_STEP_INTERVAL_MS = 850;
const MODULE = "CaptionManager";

export interface CaptionOverlayState {
  visible: boolean;
  isPreview: boolean;
  text: string;
  tokens: CaptionWordToken[];
  activeWordIndex: number;
  isSpeaking: boolean;
}

export type CaptionPreviewCommand =
  | { action: "start"; sampleText: string }
  | { action: "update"; sampleText: string }
  | { action: "stop" };

function summarizeState(state: CaptionOverlayState): Record<string, unknown> {
  return {
    visible: state.visible,
    isPreview: state.isPreview,
    isSpeaking: state.isSpeaking,
    activeWordIndex: state.activeWordIndex,
    tokensLength: state.tokens.length,
    textLength: state.text.length,
  };
}

function maxCharsForPreferences(prefs: CaptionPreferences): number {
  const usablePx = Math.max(280, prefs.maxWidth - 48);
  const avgCharPx = Math.max(8, prefs.textSize * 0.56);
  return Math.max(28, Math.min(72, Math.floor(usablePx / avgCharPx)));
}

class CaptionManager {
  private readonly sync = new CaptionSynchronizer();
  private initialized = false;
  private hideTimer: number | null = null;
  private previewTimer: number | null = null;
  private activePhrases: CaptionPhrase[] = [];
  private activePhraseIndex = -1;
  private prefs: CaptionPreferences = captionSettings.getEffectivePreferences();
  private state: CaptionOverlayState = {
    visible: false,
    isPreview: false,
    text: "",
    tokens: [],
    activeWordIndex: -1,
    isSpeaking: false,
  };
  private hasEverShown = false;

  init(): () => void {
    captionLog("info", MODULE, "init_called", {
      alreadyInitialized: this.initialized,
    });

    if (this.initialized) {
      captionLog("warn", MODULE, "init_skipped_already_initialized");
      return () => {};
    }
    this.initialized = true;

    captionLog("info", MODULE, "settings_loaded", {
      enabled: this.prefs.enabled,
      bottomOffset: this.prefs.bottomOffset,
      completionBehavior: this.prefs.completionBehavior,
    });

    let firstSettingsCallback = true;
    const unsubPrefs = captionSettings.subscribe((nextPrefs) => {
      const prev = this.prefs;
      this.prefs = nextPrefs;

      if (firstSettingsCallback) {
        firstSettingsCallback = false;
      } else {
        captionLog("debug", MODULE, "settings_changed", {
          enabled: nextPrefs.enabled,
          bottomOffset: nextPrefs.bottomOffset,
          maxWidth: nextPrefs.maxWidth,
        });
      }

      if (!nextPrefs.enabled && !this.state.isPreview) {
        if (this.state.visible && this.hasEverShown) {
          captionLog("info", MODULE, "captions_disabled_hiding");
          this.hideImmediately("captions_disabled");
        }
        return;
      }

      if (
        this.state.visible &&
        (prev.bottomOffset !== nextPrefs.bottomOffset ||
          prev.maxWidth !== nextPrefs.maxWidth)
      ) {
        void invoke("reposition_captions_overlay", {
          bottomOffset: nextPrefs.bottomOffset,
          maxWidth: nextPrefs.maxWidth,
        }).catch((err) => {
          captionLog("error", MODULE, "reposition_captions_overlay_failed", {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    });

    const unsubProgress = ttsManager.subscribeProgress((event) => {
      captionLog("debug", MODULE, `tts_event_${event.type}`, {
        captionsEnabled: this.prefs.enabled,
        ...(event.type === "start" ? { textLength: event.text.length, lang: event.lang } : {}),
        ...(event.type === "boundary"
          ? { charIndex: event.charIndex, charLength: event.charLength }
          : {}),
        ...(event.type === "error" ? { message: event.message } : {}),
      });

      if (!this.prefs.enabled) {
        if (this.state.visible && !this.state.isPreview) {
          this.hideImmediately("captions_disabled");
        }
        return;
      }

      switch (event.type) {
        case "start":
          this.handleSpeechStart(event.text);
          break;
        case "boundary":
          this.sync.handleBoundary(event.charIndex);
          break;
        case "pause":
          this.sync.pause();
          break;
        case "resume":
          this.sync.resume();
          break;
        case "stop":
        case "error":
          this.handleSpeechStopped();
          break;
        case "end":
          this.handleSpeechCompleted();
          break;
      }
    });
    captionLog("info", MODULE, "tts_progress_listener_registered");

    const unlistenPreview = listen<CaptionPreviewCommand>(
      CAPTION_PREVIEW_COMMAND_EVENT,
      (event) => {
        const cmd = event.payload;
        if (!cmd) return;
        captionLog("info", MODULE, "preview_command_received", {
          action: cmd.action,
        });
        if (cmd.action === "stop") {
          this.stopPreview("preview_stopped");
        } else {
          this.startOrUpdatePreview(cmd.sampleText, cmd.action);
        }
      },
    );

    const unlistenSettingsClosed = listen("friday://settings-closed", () => {
      captionLog("info", MODULE, "settings_closed_event_received");
      captionSettings.clearPreviewPreferences();
      this.stopPreview("settings_closed");
    });

    const unlistenCaptionsReady = listen(CAPTION_READY_EVENT, () => {
      captionLog("info", MODULE, "CAPTION_READY_EVENT_received", {
        ...summarizeState(this.state),
      });
      if (this.state.visible) {
        void emit(CAPTION_STATE_EVENT, this.state).catch((err) => {
          captionLog("error", MODULE, "CAPTION_STATE_EVENT_reemit_failed", {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
      if (this.state.isPreview) {
        captionSettings.setPreviewPreferences(
          captionSettings.getEffectivePreferences(),
        );
      }
    });

    return () => {
      captionLog("info", MODULE, "init_cleanup_running");
      unsubPrefs();
      unsubProgress();
      void unlistenPreview.then((unlisten) => unlisten());
      void unlistenSettingsClosed.then((unlisten) => unlisten());
      void unlistenCaptionsReady.then((unlisten) => unlisten());
      if (this.state.visible) {
        this.hideImmediately("cleanup");
      }
      this.initialized = false;
    };
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private clearPreviewTimer(): void {
    if (this.previewTimer !== null) {
      clearInterval(this.previewTimer);
      this.previewTimer = null;
    }
  }

  private publishState(next: CaptionOverlayState, reason: string): Promise<void> {
    this.state = next;
    captionLog("debug", MODULE, "publishState", {
      reason,
      ...summarizeState(next),
    });

    const storePromise = invoke("set_caption_state", {
      stateJson: JSON.stringify(next),
    }).catch((err) => {
      captionLog("error", MODULE, "set_caption_state_failed", {
        reason,
        error: err instanceof Error ? err.message : String(err),
      });
    });

    void emit(CAPTION_STATE_EVENT, next).catch((err) => {
      captionLog("error", MODULE, "CAPTION_STATE_EVENT_emit_failed", {
        reason,
        error: err instanceof Error ? err.message : String(err),
      });
    });

    return storePromise;
  }

  private showOverlay(): void {
    void invoke("show_captions_overlay", {
      bottomOffset: this.prefs.bottomOffset,
      maxWidth: this.prefs.maxWidth,
    }).catch((err) => {
      captionLog("error", MODULE, "show_captions_overlay_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  private startOrUpdatePreview(
    sampleText: string,
    action: "start" | "update",
  ): void {
    if (this.state.isSpeaking) {
      captionLog("warn", MODULE, "preview_skipped_speaking_active");
      return;
    }
    this.clearHideTimer();
    this.clearPreviewTimer();

    const text = sampleText.trim() || "Hello! How can I help you today?";
    const phrases = segmentCaptionPhrases(text, maxCharsForPreferences(this.prefs));
    this.activePhrases = phrases;
    this.activePhraseIndex = 0;

    const firstPhrase = phrases[0];
    const firstTokens = firstPhrase?.tokens ?? [];
    let currentWordIndex = firstTokens.length > 0 ? 0 : -1;

    this.hasEverShown = true;
    void this.publishState(
      {
        visible: true,
        isPreview: true,
        text: firstPhrase?.text ?? text,
        tokens: firstTokens,
        activeWordIndex: currentWordIndex,
        isSpeaking: false,
      },
      `preview_${action}`,
    ).then(() => {
      this.showOverlay();
    });

    const totalWords = phrases.reduce((sum, p) => sum + p.tokens.length, 0);
    if (totalWords > 1) {
      this.previewTimer = window.setInterval(() => {
        if (!this.state.isPreview || this.state.isSpeaking) {
          this.clearPreviewTimer();
          return;
        }
        const phrase = this.activePhrases[this.activePhraseIndex];
        if (!phrase) return;

        if (currentWordIndex < phrase.tokens.length - 1) {
          currentWordIndex += 1;
        } else {
          this.activePhraseIndex =
            (this.activePhraseIndex + 1) % this.activePhrases.length;
          currentWordIndex = 0;
        }

        const nextPhrase = this.activePhrases[this.activePhraseIndex];
        if (!nextPhrase) return;

        void this.publishState(
          {
            ...this.state,
            text: nextPhrase.text,
            tokens: nextPhrase.tokens,
            activeWordIndex: currentWordIndex,
          },
          "preview_word_step",
        );
      }, PREVIEW_STEP_INTERVAL_MS);
    }
  }

  private stopPreview(reason = "preview_stopped"): void {
    captionLog("info", MODULE, "preview_stop", {
      reason,
      wasPreview: this.state.isPreview,
    });
    this.clearPreviewTimer();
    if (!this.state.isPreview) return;
    this.hideImmediately(reason);
  }

  private handleSpeechStart(text: string): void {
    this.clearHideTimer();
    this.clearPreviewTimer();

    const maxChars = maxCharsForPreferences(this.prefs);
    const phrases = segmentCaptionPhrases(text, maxChars);
    this.activePhrases = phrases;
    this.activePhraseIndex = 0;

    const firstPhrase = phrases[0];
    const firstTokens = firstPhrase?.tokens ?? [];

    captionLog("info", MODULE, "phrase_segmentation_completed", {
      phraseCount: phrases.length,
      firstPhraseTokens: firstTokens.length,
    });

    this.hasEverShown = true;
    const initialState: CaptionOverlayState = {
      visible: true,
      isPreview: false,
      text: firstPhrase?.text ?? text,
      tokens: firstTokens,
      activeWordIndex: firstTokens.length > 0 ? 0 : -1,
      isSpeaking: true,
    };
    this.state = initialState;

    this.sync.start(
      text,
      ({ phraseIndex, wordIndex }) => {
        if (!this.prefs.enabled) return;
        if (
          phraseIndex === this.activePhraseIndex &&
          wordIndex === this.state.activeWordIndex
        ) {
          return;
        }
        const phrase = this.activePhrases[phraseIndex];
        if (!phrase) return;

        this.activePhraseIndex = phraseIndex;
        void this.publishState(
          {
            ...this.state,
            text: phrase.text,
            tokens: phrase.tokens,
            activeWordIndex: wordIndex,
          },
          "phrase_word_step",
        );
      },
      maxChars,
    );

    void this.publishState(initialState, "speech_start").then(() => {
      this.showOverlay();
    });
  }

  private handleSpeechStopped(): void {
    captionLog("info", MODULE, "handle_speech_stopped", {
      isPreview: this.state.isPreview,
    });
    this.sync.stop();
    if (!this.state.isPreview) {
      this.hideImmediately("explicit_stop");
    }
  }

  private handleSpeechCompleted(): void {
    captionLog("info", MODULE, "handle_speech_completed", {
      completionBehavior: this.prefs.completionBehavior,
    });
    this.sync.stop();
    this.clearHideTimer();

    if (this.prefs.completionBehavior === "hide-immediately") {
      this.hideImmediately("speech_completed");
      return;
    }

    void this.publishState(
      {
        ...this.state,
        activeWordIndex: -1,
        isSpeaking: false,
      },
      "speech_completed",
    );

    if (this.prefs.completionBehavior === "hide-after-delay") {
      this.hideTimer = window.setTimeout(() => {
        this.hideTimer = null;
        this.hideImmediately("speech_completed");
      }, COMPLETION_HIDE_DELAY_MS);
    }
  }

  hideImmediately(reason = "explicit_stop"): void {
    captionLog("info", MODULE, "caption_hide_requested", {
      reason,
      ...summarizeState(this.state),
    });
    this.clearHideTimer();
    this.clearPreviewTimer();
    this.sync.stop();
    this.activePhrases = [];
    this.activePhraseIndex = -1;
    void this.publishState(
      {
        visible: false,
        isPreview: false,
        text: "",
        tokens: [],
        activeWordIndex: -1,
        isSpeaking: false,
      },
      "hide_immediately",
    );
    void invoke("hide_captions_overlay").catch((err) => {
      captionLog("error", MODULE, "hide_captions_overlay_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }
}

export const captionManager = new CaptionManager();
