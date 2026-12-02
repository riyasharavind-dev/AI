const CAPTION2_PREFS_STORAGE_KEY = "friday.captions2.preferences";

export type Caption2Preferences = {
  enabled: boolean;
};

export const DEFAULT_CAPTION2_PREFERENCES: Caption2Preferences = {
  enabled: true,
};

function readSavedPreferences(): Caption2Preferences {
  try {
    const raw = localStorage.getItem(CAPTION2_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAPTION2_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<Caption2Preferences>;
    return { ...DEFAULT_CAPTION2_PREFERENCES, ...parsed };
  } catch {
    return { ...DEFAULT_CAPTION2_PREFERENCES };
  }
}

function writeSavedPreferences(prefs: Caption2Preferences): void {
  try {
    localStorage.setItem(CAPTION2_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

class Caption2SettingsStore {
  private prefs: Caption2Preferences = readSavedPreferences();

  getEnabled(): boolean {
    return this.prefs.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.prefs = { ...this.prefs, enabled };
    writeSavedPreferences(this.prefs);
  }
}

export const caption2Settings = new Caption2SettingsStore();
