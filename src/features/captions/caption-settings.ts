import { emit, listen } from "@tauri-apps/api/event";

const CAPTION_PREFS_STORAGE_KEY = "friday.captions.preferences";
const CAPTION_PREFS_CHANGED_EVENT = "friday://caption-settings-changed";
const CAPTION_PREVIEW_PREFS_EVENT = "friday://caption-preview-prefs";

export type CaptionHighlightStyle = "pill" | "underline" | "glow" | "soft";
export type CaptionPositionMode = "aligned" | "custom";
export type CaptionHorizontalAlign = "left" | "center" | "right";
export type CaptionVerticalAlign = "top" | "center" | "bottom";
export type CaptionAlignment = "left" | "center" | "right";
export type CaptionCompletionBehavior =
  | "hide-immediately"
  | "hide-after-delay"
  | "keep-until-next";

export interface CaptionPreferences {
  enabled: boolean;
  textSize: number;
  textColor: string;
  fontFamily: string;
  fontWeight: number;
  maxWidth: number;
  alignment: CaptionAlignment;
  highlightColor: string;
  highlightTextColor: string;
  highlightStyle: CaptionHighlightStyle;
  highlightIntensity: number;
  highlightAnimation: boolean;
  backgroundVisible: boolean;
  backgroundColor: string;
  backgroundOpacity: number;
  cornerRadius: number;
  boxPadding: number;
  boxShadow: boolean;
  boxBorder: boolean;
  bottomOffset: number;
  completionBehavior: CaptionCompletionBehavior;
  sampleText: string;
}

export const DEFAULT_CAPTION_PREFERENCES: CaptionPreferences = {
  enabled: true,
  textSize: 16,
  textColor: "#ffffff",
  fontFamily: "Segoe UI",
  fontWeight: 500,
  maxWidth: 720,
  alignment: "center",
  highlightColor: "#3b82f6",
  highlightTextColor: "#ffffff",
  highlightStyle: "pill",
  highlightIntensity: 0.34,
  highlightAnimation: true,
  backgroundVisible: true,
  backgroundColor: "#0a0b0f",
  backgroundOpacity: 0.78,
  cornerRadius: 16,
  boxPadding: 10,
  boxShadow: true,
  boxBorder: true,
  bottomOffset: 14,
  completionBehavior: "hide-after-delay",
  sampleText: "Hello! How can I help you today?",
};

type PreferencesListener = (effectivePrefs: CaptionPreferences) => void;

function readSavedPreferences(): CaptionPreferences {
  try {
    const raw = localStorage.getItem(CAPTION_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAPTION_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<CaptionPreferences>;
    return { ...DEFAULT_CAPTION_PREFERENCES, ...parsed };
  } catch {
    return { ...DEFAULT_CAPTION_PREFERENCES };
  }
}

function writeSavedPreferences(prefs: CaptionPreferences): void {
  try {
    localStorage.setItem(CAPTION_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

class CaptionSettingsStore {
  private readonly listeners = new Set<PreferencesListener>();
  private savedPrefs: CaptionPreferences = readSavedPreferences();
  private previewPrefs: CaptionPreferences | null = null;

  constructor() {
    void listen<CaptionPreferences>(CAPTION_PREFS_CHANGED_EVENT, (event) => {
      if (event.payload) {
        this.savedPrefs = { ...DEFAULT_CAPTION_PREFERENCES, ...event.payload };
        this.previewPrefs = null;
        this.notify();
      }
    }).catch(() => {});

    void listen<CaptionPreferences | null>(CAPTION_PREVIEW_PREFS_EVENT, (event) => {
      this.previewPrefs = event.payload
        ? { ...DEFAULT_CAPTION_PREFERENCES, ...event.payload }
        : null;
      this.notify();
    }).catch(() => {});
  }

  private notify(): void {
    const effective = this.getEffectivePreferences();
    for (const listener of this.listeners) {
      listener(effective);
    }
  }

  getSavedPreferences(): CaptionPreferences {
    return this.savedPrefs;
  }

  getEffectivePreferences(): CaptionPreferences {
    return this.previewPrefs ?? this.savedPrefs;
  }

  setPreviewPreferences(draft: CaptionPreferences): void {
    this.previewPrefs = { ...DEFAULT_CAPTION_PREFERENCES, ...draft };
    this.notify();
    void emit(CAPTION_PREVIEW_PREFS_EVENT, this.previewPrefs).catch(() => {});
  }

  clearPreviewPreferences(): void {
    this.previewPrefs = null;
    this.notify();
    void emit(CAPTION_PREVIEW_PREFS_EVENT, null).catch(() => {});
  }

  savePreferences(next: CaptionPreferences): void {
    this.savedPrefs = { ...DEFAULT_CAPTION_PREFERENCES, ...next };
    this.previewPrefs = null;
    writeSavedPreferences(this.savedPrefs);
    this.notify();
    void emit(CAPTION_PREFS_CHANGED_EVENT, this.savedPrefs).catch(() => {});
  }

  subscribe(listener: PreferencesListener): () => void {
    this.listeners.add(listener);
    listener(this.getEffectivePreferences());
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const captionSettings = new CaptionSettingsStore();
