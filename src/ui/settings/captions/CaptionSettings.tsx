import React, { useEffect, useState } from "react";
import { emit } from "@tauri-apps/api/event";
import {
  CAPTION_PREVIEW_COMMAND_EVENT,
  captionSettings,
  DEFAULT_CAPTION_PREFERENCES,
  type CaptionCompletionBehavior,
  type CaptionHighlightStyle,
  type CaptionPreferences,
  type CaptionPreviewCommand,
} from "../../../features/captions";
import "./caption-settings.css";

const SYSTEM_FONTS = [
  "Segoe UI",
  "Nirmala UI",
  "Arial",
  "Verdana",
  "Georgia",
  "Consolas",
];

const TEXT_COLOR_PRESETS = ["#f3f4f6", "#ffffff", "#93c5fd", "#fde68a"];
const HIGHLIGHT_COLOR_PRESETS = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b"];
const BG_COLOR_PRESETS = ["#0a0b0f", "#101010", "#111827", "#000000"];

export const CaptionSettings: React.FC = () => {
  const [draft, setDraft] = useState<CaptionPreferences>(() =>
    captionSettings.getSavedPreferences(),
  );
  const [isDirty, setIsDirty] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const sendPreviewCommand = (cmd: CaptionPreviewCommand) => {
    void emit(CAPTION_PREVIEW_COMMAND_EVENT, cmd).catch(() => {});
  };

  useEffect(() => {
    const saved = captionSettings.getSavedPreferences();
    setDraft(saved);
    captionSettings.setPreviewPreferences(saved);
    sendPreviewCommand({ action: "start", sampleText: saved.sampleText });

    return () => {
      captionSettings.clearPreviewPreferences();
      sendPreviewCommand({ action: "stop" });
    };
  }, []);

  const updateDraft = (partial: Partial<CaptionPreferences>) => {
    const next = { ...draft, ...partial };
    setDraft(next);
    setIsDirty(true);
    setStatusNotice(null);
    captionSettings.setPreviewPreferences(next);

    if ("sampleText" in partial) {
      sendPreviewCommand({
        action: "update",
        sampleText: next.sampleText,
      });
    }
  };

  const handleSave = () => {
    captionSettings.savePreferences(draft);
    captionSettings.setPreviewPreferences(draft);
    setIsDirty(false);
    setStatusNotice("Caption settings saved.");
  };

  const handleCancel = () => {
    const saved = captionSettings.getSavedPreferences();
    setDraft(saved);
    setIsDirty(false);
    setStatusNotice("Reverted to saved settings.");
    captionSettings.setPreviewPreferences(saved);
    sendPreviewCommand({ action: "update", sampleText: saved.sampleText });
  };

  const handleReset = () => {
    const defaults = { ...DEFAULT_CAPTION_PREFERENCES };
    setDraft(defaults);
    setIsDirty(true);
    setStatusNotice("Defaults loaded. Click Save to keep them.");
    captionSettings.setPreviewPreferences(defaults);
    sendPreviewCommand({ action: "update", sampleText: defaults.sampleText });
  };

  return (
    <div className="captions-settings-page">
      <header className="captions-settings-header">
        <div>
          <h2 className="captions-settings-title">Captions</h2>
          <p className="captions-settings-subtitle">
            Live preview is active on your desktop. The overlay is click-through and stays horizontally centered.
          </p>
        </div>
        {isDirty && <span className="captions-dirty-badge">Unsaved changes</span>}
      </header>

      <section className="captions-card">
        <div className="captions-card-row">
          <div>
            <h3 className="captions-card-title">General</h3>
            <p className="captions-card-desc">
              Enable or disable live desktop captions when FRIDAY speaks.
            </p>
          </div>
          <label className="captions-switch">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => updateDraft({ enabled: e.target.checked })}
            />
            <span className="captions-switch-slider" />
          </label>
        </div>

        <div className="captions-grid captions-grid--spaced">
          <label className="captions-field captions-field--full">
            <span>After Speech Completes</span>
            <select
              value={draft.completionBehavior}
              onChange={(e) =>
                updateDraft({
                  completionBehavior: e.target.value as CaptionCompletionBehavior,
                })
              }
            >
              <option value="hide-immediately">Hide immediately after speech</option>
              <option value="hide-after-delay">Keep visible briefly after speech</option>
              <option value="keep-until-next">Keep last caption until next response</option>
            </select>
          </label>
        </div>
      </section>

      <section className="captions-card">
        <h3 className="captions-card-title">Sample Text</h3>
        <p className="captions-card-desc">
          Edit the text displayed on the desktop preview overlay.
        </p>
        <input
          type="text"
          className="captions-text-input captions-text-input--spaced"
          value={draft.sampleText}
          onChange={(e) => updateDraft({ sampleText: e.target.value })}
          placeholder="Hello! How can I help you today?"
        />
      </section>

      <section className="captions-card">
        <h3 className="captions-card-title">Desktop Position</h3>
        <p className="captions-card-desc">
          Subtitles remain horizontally centered. Adjust how close they sit to the bottom edge of your monitor.
        </p>

        <div className="captions-grid captions-grid--spaced">
          <label className="captions-field">
            <span>Distance from Bottom Edge ({draft.bottomOffset}px)</span>
            <input
              type="range"
              min={0}
              max={400}
              step={2}
              value={draft.bottomOffset}
              onChange={(e) =>
                updateDraft({ bottomOffset: Number(e.target.value) })
              }
            />
          </label>

          <label className="captions-field">
            <span>Bottom Offset (px)</span>
            <input
              type="number"
              min={0}
              max={800}
              value={draft.bottomOffset}
              onChange={(e) =>
                updateDraft({
                  bottomOffset: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </label>
        </div>
      </section>

      <section className="captions-card">
        <h3 className="captions-card-title">Text Appearance</h3>
        <div className="captions-grid captions-grid--spaced">
          <label className="captions-field">
            <span>Text Size ({draft.textSize}px)</span>
            <input
              type="range"
              min={12}
              max={26}
              value={draft.textSize}
              onChange={(e) => updateDraft({ textSize: Number(e.target.value) })}
            />
          </label>

          <label className="captions-field">
            <span>Max Width ({draft.maxWidth}px)</span>
            <input
              type="range"
              min={360}
              max={1100}
              step={20}
              value={draft.maxWidth}
              onChange={(e) => updateDraft({ maxWidth: Number(e.target.value) })}
            />
          </label>

          <label className="captions-field">
            <span>Font Family</span>
            <select
              value={draft.fontFamily}
              onChange={(e) => updateDraft({ fontFamily: e.target.value })}
            >
              {SYSTEM_FONTS.map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </select>
          </label>

          <label className="captions-field captions-field--full">
            <span>Font Weight</span>
            <select
              value={draft.fontWeight}
              onChange={(e) => updateDraft({ fontWeight: Number(e.target.value) })}
            >
              <option value={400}>Regular (400)</option>
              <option value={500}>Medium (500)</option>
              <option value={600}>SemiBold (600)</option>
              <option value={700}>Bold (700)</option>
            </select>
          </label>

        </div>
      </section>

      <section className="captions-card">
        <h3 className="captions-card-title">Word Highlight</h3>
        <div className="captions-grid captions-grid--spaced">
          <label className="captions-field">
            <span>Highlight Style</span>
            <select
              value={draft.highlightStyle}
              onChange={(e) =>
                updateDraft({
                  highlightStyle: e.target.value as CaptionHighlightStyle,
                })
              }
            >
              <option value="pill">Pill</option>
              <option value="soft">Soft</option>
              <option value="underline">Underline</option>
              <option value="glow">Glow</option>
            </select>
          </label>

          <label className="captions-field">
            <span>Intensity ({Math.round(draft.highlightIntensity * 100)}%)</span>
            <input
              type="range"
              min={0.1}
              max={0.9}
              step={0.05}
              value={draft.highlightIntensity}
              onChange={(e) =>
                updateDraft({ highlightIntensity: Number(e.target.value) })
              }
            />
          </label>

          <div className="captions-field">
            <span>Highlight Color</span>
            <div className="captions-color-row">
              {HIGHLIGHT_COLOR_PRESETS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`captions-swatch ${
                    draft.highlightColor.toLowerCase() === color ? "captions-swatch--active" : ""
                  }`}
                  style={{ backgroundColor: color }}
                  onClick={() => updateDraft({ highlightColor: color })}
                  aria-label={`Highlight color ${color}`}
                />
              ))}
              <input
                type="color"
                value={draft.highlightColor}
                onChange={(e) => updateDraft({ highlightColor: e.target.value })}
                aria-label="Custom highlight color"
              />
            </div>
          </div>

          <div className="captions-field">
            <span>Highlighted Text Color</span>
            <div className="captions-color-row">
              {TEXT_COLOR_PRESETS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`captions-swatch ${
                    draft.highlightTextColor.toLowerCase() === color
                      ? "captions-swatch--active"
                      : ""
                  }`}
                  style={{ backgroundColor: color }}
                  onClick={() => updateDraft({ highlightTextColor: color })}
                  aria-label={`Highlighted text color ${color}`}
                />
              ))}
              <input
                type="color"
                value={draft.highlightTextColor}
                onChange={(e) =>
                  updateDraft({ highlightTextColor: e.target.value })
                }
                aria-label="Custom highlighted text color"
              />
            </div>
          </div>

          <div className="captions-card-row captions-field--full">
            <span className="captions-inline-label">Highlight Animation</span>
            <label className="captions-switch">
              <input
                type="checkbox"
                checked={draft.highlightAnimation}
                onChange={(e) =>
                  updateDraft({ highlightAnimation: e.target.checked })
                }
              />
              <span className="captions-switch-slider" />
            </label>
          </div>
        </div>
      </section>

      <section className="captions-card">
        <div className="captions-card-row">
          <div>
            <h3 className="captions-card-title">Show Caption Box</h3>
            <p className="captions-card-desc">
              Turn off for pure floating text with no background, border, or shadow.
            </p>
          </div>
          <label className="captions-switch">
            <input
              type="checkbox"
              checked={draft.backgroundVisible}
              onChange={(e) =>
                updateDraft({ backgroundVisible: e.target.checked })
              }
            />
            <span className="captions-switch-slider" />
          </label>
        </div>

        {draft.backgroundVisible && (
          <div className="captions-grid captions-grid--spaced">
            <label className="captions-field">
              <span>Transparency ({Math.round(draft.backgroundOpacity * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={draft.backgroundOpacity}
                onChange={(e) =>
                  updateDraft({ backgroundOpacity: Number(e.target.value) })
                }
              />
            </label>

            <label className="captions-field">
              <span>Corner Radius ({draft.cornerRadius}px)</span>
              <input
                type="range"
                min={0}
                max={32}
                value={draft.cornerRadius}
                onChange={(e) =>
                  updateDraft({ cornerRadius: Number(e.target.value) })
                }
              />
            </label>

            <label className="captions-field">
              <span>Box Padding ({draft.boxPadding}px)</span>
              <input
                type="range"
                min={4}
                max={28}
                value={draft.boxPadding}
                onChange={(e) =>
                  updateDraft({ boxPadding: Number(e.target.value) })
                }
              />
            </label>

            <div className="captions-field">
              <span>Background Color</span>
              <div className="captions-color-row">
                {BG_COLOR_PRESETS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`captions-swatch ${
                      draft.backgroundColor.toLowerCase() === color
                        ? "captions-swatch--active"
                        : ""
                    }`}
                    style={{ backgroundColor: color }}
                    onClick={() => updateDraft({ backgroundColor: color })}
                    aria-label={`Background color ${color}`}
                  />
                ))}
                <input
                  type="color"
                  value={draft.backgroundColor}
                  onChange={(e) =>
                    updateDraft({ backgroundColor: e.target.value })
                  }
                  aria-label="Custom background color"
                />
              </div>
            </div>

            <div className="captions-card-row">
              <span className="captions-inline-label">Border</span>
              <label className="captions-switch">
                <input
                  type="checkbox"
                  checked={draft.boxBorder}
                  onChange={(e) => updateDraft({ boxBorder: e.target.checked })}
                />
                <span className="captions-switch-slider" />
              </label>
            </div>

            <div className="captions-card-row">
              <span className="captions-inline-label">Subtle Shadow</span>
              <label className="captions-switch">
                <input
                  type="checkbox"
                  checked={draft.boxShadow}
                  onChange={(e) => updateDraft({ boxShadow: e.target.checked })}
                />
                <span className="captions-switch-slider" />
              </label>
            </div>
          </div>
        )}
      </section>

      <footer className="captions-actions-bar">
        <div className="captions-actions-left">
          <button
            type="button"
            className="captions-secondary-btn"
            onClick={handleReset}
          >
            Reset
          </button>
          {statusNotice && (
            <span className="captions-status-notice">{statusNotice}</span>
          )}
        </div>
        <div className="captions-actions-right">
          <button
            type="button"
            className="captions-secondary-btn"
            onClick={handleCancel}
            disabled={!isDirty}
          >
            Cancel
          </button>
          <button
            type="button"
            className="captions-primary-btn"
            onClick={handleSave}
          >
            Save
          </button>
        </div>
      </footer>
    </div>
  );
};
