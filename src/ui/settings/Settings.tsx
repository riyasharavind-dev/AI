import React, { useEffect, useState } from "react";
import { ApiConnector } from "./api-connector/ApiConnector";
import { Appearance } from "./appearance/Appearance";
import { CaptionSettings } from "./captions/CaptionSettings";
import { SpeechSettings } from "./speech/SpeechSettings";
import { Caption2Settings } from "./caption2/Caption2Settings";
import "./settings.css";

type SettingsSection = "position" | "api-connector" | "speech" | "captions" | "caption2";

export const Settings: React.FC = () => {
  const [activeSection, setActiveSection] = useState<SettingsSection>("position");

  useEffect(() => {
    document.documentElement.classList.add("settings-mode");
    return () => {
      document.documentElement.classList.remove("settings-mode");
    };
  }, []);

  return (
    <div className="settings-shell">
      <aside className="settings-sidebar">
        <div className="settings-brand">FRIDAY</div>
        <nav className="settings-nav" aria-label="Settings navigation">
          <div className="settings-nav-group">
            <span className="settings-nav-group-label">Appearance</span>
            <button
              type="button"
              className={`settings-nav-item ${
                activeSection === "position" ? "settings-nav-item--active" : ""
              }`}
              onClick={() => setActiveSection("position")}
            >
              Position
            </button>
          </div>
          <div className="settings-nav-group">
            <span className="settings-nav-group-label">Intelligence</span>
            <button
              type="button"
              className={`settings-nav-item ${
                activeSection === "api-connector" ? "settings-nav-item--active" : ""
              }`}
              onClick={() => setActiveSection("api-connector")}
            >
              API Connector
            </button>
          </div>
          <div className="settings-nav-group">
            <span className="settings-nav-group-label">Speech</span>
            <button
              type="button"
              className={`settings-nav-item ${
                activeSection === "speech" ? "settings-nav-item--active" : ""
              }`}
              onClick={() => setActiveSection("speech")}
            >
              Speech &amp; Voice
            </button>
            <button
              type="button"
              className={`settings-nav-item ${
                activeSection === "captions" ? "settings-nav-item--active" : ""
              }`}
              onClick={() => setActiveSection("captions")}
            >
              Captions
            </button>
          </div>
        </nav>
      </aside>
      <main className="settings-content">
        {activeSection === "position" && <Appearance />}
        {activeSection === "api-connector" && <ApiConnector />}
        {activeSection === "speech" && <SpeechSettings />}
        {activeSection === "captions" && <CaptionSettings />}
        {activeSection === "caption2" && <Caption2Settings />}
      </main>
    </div>
  );
};

export default Settings;
