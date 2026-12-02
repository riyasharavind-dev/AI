import React, { useEffect, useState } from "react";
import { caption2Settings } from "../../../features/captions-2/caption2-settings";
import "./caption2-settings.css";

export const Caption2Settings: React.FC = () => {
  const [enabled, setEnabled] = useState(caption2Settings.getEnabled());

  useEffect(() => {
    setEnabled(caption2Settings.getEnabled());
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.checked;
    setEnabled(value);
    caption2Settings.setEnabled(value);
  };

  return (
    <div className="c2-settings-page">
      <header className="c2-settings-header">
        <h2 className="c2-settings-title">Caption 2</h2>
        <p className="c2-settings-subtitle">
          Display FRIDAY&#39;s spoken text on your desktop as simple white captions.
        </p>
      </header>

      <section className="c2-card">
        <div className="c2-card-row">
          <div>
            <h3 className="c2-card-title">Enable Caption 2</h3>
            <p className="c2-card-desc">
              Show plain white captions at the bottom of your screen whenever FRIDAY speaks.
            </p>
          </div>
          <label className="c2-switch">
            <input
              type="checkbox"
              checked={enabled}
              onChange={handleChange}
            />
            <span className="c2-switch-slider" />
          </label>
        </div>
      </section>
    </div>
  );
};
