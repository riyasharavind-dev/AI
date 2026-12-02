import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { ttsManager, type TtsProgressEvent } from "../speech";
import { caption2Settings } from "./caption2-settings";

export const CAPTION2_TEXT_EVENT = "caption2://text";
const MODULE = "Caption2Manager";

class Caption2Manager {
  private initialized = false;
  private currentText = "";
  private showTimer: number | null = null;
  private readonly HIDE_DELAY_MS = 800;

  init(): () => void {
    if (this.initialized) {
      console.log("[Caption2] Already initialized, skipping");
      return () => {};
    }
    this.initialized = true;
    const isEnabled = caption2Settings.getEnabled();
    console.log("[Caption2] Initializing manager, enabled =", isEnabled);

    const unsubText = listen<string>(CAPTION2_TEXT_EVENT, (event) => {
      if (!this.initialized) return;
      this.currentText = event.payload ?? "";
    }).catch(() => {});

    const unsubProgress = ttsManager.subscribeProgress((event: TtsProgressEvent) => {
      if (!this.initialized || !caption2Settings.getEnabled()) return;

      switch (event.type) {
        case "start":
          this.onSpeechStarted(event.text);
          break;
        case "stop":
        case "error":
          this.onSpeechStopped();
          break;
        case "end":
          this.onSpeechEnded();
          break;
      }
    });

    return () => {
      this.initialized = false;
      this.clearHideTimer();
      void unsubText.then((u) => u());
      unsubProgress();
    };
  }

  private onSpeechStarted(text: string): void {
    this.clearHideTimer();
    this.currentText = text;
    console.log("[Caption2] Speech started, showing window...");
    void invoke("show_caption2_window").then(() => {
      console.log("[Caption2] Window shown successfully");
      void invoke("set_caption2_text", { text }).then(() => {
        console.log("[Caption2] Text sent to window:", text.substring(0, 30));
      }).catch((err) => console.error("[Caption2] Failed to set text:", err));
    }).catch((err) => console.error("[Caption2] Failed to show window:", err));
  }

  private onSpeechStopped(): void {
    this.clearHideTimer();
    void invoke("hide_caption2_window").catch(console.error);
  }

  private onSpeechEnded(): void {
    this.clearHideTimer();
    this.showTimer = window.setTimeout(() => {
      this.showTimer = null;
      if (this.currentText) {
        void invoke("hide_caption2_window").catch(console.error);
      }
    }, this.HIDE_DELAY_MS);
  }

  private clearHideTimer(): void {
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
  }

}

export const caption2Manager = new Caption2Manager();
