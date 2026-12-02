import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import type { PositionState, PresetPosition } from "../../../../types/position";
import "./position.css";

const PRESETS: { id: PresetPosition; label: string; row: number; col: number }[] = [
  { id: "top-left", label: "Top Left", row: 1, col: 1 },
  { id: "top-center", label: "Top Centre", row: 1, col: 2 },
  { id: "top-right", label: "Top Right", row: 1, col: 3 },
  { id: "bottom-left", label: "Bottom Left", row: 2, col: 1 },
  { id: "bottom-center", label: "Bottom Centre", row: 2, col: 2 },
  { id: "bottom-right", label: "Bottom Right", row: 2, col: 3 },
];

export const Position: React.FC = () => {
  const [positionState, setPositionState] = useState<PositionState | null>(null);
  const [customX, setCustomX] = useState<string>("");
  const [customY, setCustomY] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const syncInputs = (state: PositionState) => {
    setPositionState(state);
    setCustomX(String(state.x));
    setCustomY(String(state.y));
  };

  useEffect(() => {
    void emit("friday://island-drag-mode", true).catch(() => {});

    void invoke<PositionState>("get_position_state")
      .then(syncInputs)
      .catch((err) => setError(String(err)));

    const unlistenPromise = listen<PositionState>("island-position-changed", (event) => {
      syncInputs(event.payload);
    });

    return () => {
      void emit("friday://island-drag-mode", false).catch(() => {});
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  const handleSelectPreset = async (preset: PresetPosition) => {
    setError(null);
    try {
      const updated = await invoke<PositionState>("apply_preset_position", { preset });
      syncInputs(updated);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleApplyCoordinates = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const x = Number.parseInt(customX, 10);
    const y = Number.parseInt(customY, 10);
    if (Number.isNaN(x) || Number.isNaN(y)) {
      setError("Enter valid integer X and Y coordinates.");
      return;
    }

    try {
      const updated = await invoke<PositionState>("set_custom_position", { x, y });
      syncInputs(updated);
    } catch (err) {
      setError(String(err));
    }
  };

  const activePreset = positionState?.mode === "preset" ? positionState.preset : null;

  return (
    <section className="position-section">
      <div className="position-card">
        <div className="position-card-header">
          <div>
            <h3 className="position-card-title">Preset Positions</h3>
            <p className="position-card-desc">
              Snap the FRIDAY Island to a fixed anchor on your current display.
            </p>
          </div>
          <span className="position-mode-badge">
            {positionState?.mode === "custom" ? "Custom (Dragged)" : "Preset"}
          </span>
        </div>

        <div className="position-grid" role="radiogroup" aria-label="Island preset positions">
          {PRESETS.map((preset) => {
            const isSelected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`position-preset-btn ${isSelected ? "position-preset-btn--active" : ""}`}
                onClick={() => void handleSelectPreset(preset.id)}
              >
                <span className="position-preview-screen" aria-hidden="true">
                  <span
                    className={`position-preview-pill position-preview-pill--r${preset.row}c${preset.col}`}
                  />
                </span>
                <span className="position-preset-label">{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="position-card">
        <div className="position-card-header">
          <div>
            <h3 className="position-card-title">Free Positioning</h3>
            <p className="position-card-desc">
              Drag the Island anywhere on your desktop. Coordinates stay within visible screen bounds and persist across restarts.
            </p>
          </div>
        </div>

        <form className="position-coords-form" onSubmit={(e) => void handleApplyCoordinates(e)}>
          <label className="position-coord-field">
            <span>X (px)</span>
            <input
              type="number"
              value={customX}
              onChange={(e) => setCustomX(e.target.value)}
            />
          </label>
          <label className="position-coord-field">
            <span>Y (px)</span>
            <input
              type="number"
              value={customY}
              onChange={(e) => setCustomY(e.target.value)}
            />
          </label>
          <button type="submit" className="position-apply-btn">
            Apply
          </button>
        </form>

        {error && <p className="position-error">{error}</p>}
      </div>
    </section>
  );
};
