import React, { useEffect, useState } from "react";
import { ttsManager, type NativeVoice, type TtsState } from "../../../features/speech";
import "./speech-settings.css";

const DEFAULT_TEST_SENTENCE = "Hello, I am FRIDAY. Your voice settings are ready.";

export const SpeechSettings: React.FC = () => {
  const [ttsState, setTtsState] = useState<TtsState>(() => ttsManager.getState());
  const [voiceFilter, setVoiceFilter] = useState("");
  const [testText, setTestText] = useState(DEFAULT_TEST_SENTENCE);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const unsubscribe = ttsManager.subscribe(setTtsState);
    void ttsManager.refreshVoices();
    return unsubscribe;
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await ttsManager.refreshVoices();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSelectVoice = (voice: NativeVoice) => {
    ttsManager.selectVoice(voice.id);
  };

  const handleTestVoice = () => {
    const sentence = testText.trim() || DEFAULT_TEST_SENTENCE;
    void ttsManager.speak(sentence);
  };

  const handleStopSpeech = () => {
    ttsManager.stop();
  };

  const normalizedFilter = voiceFilter.trim().toLowerCase();
  const visibleVoices = normalizedFilter
    ? ttsState.voices.filter(
        (v) =>
          v.name.toLowerCase().includes(normalizedFilter) ||
          v.lang.toLowerCase().includes(normalizedFilter),
      )
    : ttsState.voices;

  const isSpeaking = ttsState.status === "speaking";

  return (
    <div className="speech-page">
      <header className="speech-header">
        <h2 className="speech-title">Speech &amp; Voice</h2>
        <p className="speech-subtitle">
          Choose an installed operating-system voice for FRIDAY to read responses aloud.
        </p>
      </header>

      <section className="speech-card">
        <div className="speech-card-header">
          <div>
            <h3 className="speech-card-title">Speech Status</h3>
            <p className="speech-card-desc">
              {ttsState.selectedVoice
                ? `Active voice: ${ttsState.selectedVoice.name} (${ttsState.selectedVoice.lang})`
                : ttsState.selectedVoiceMissing
                  ? "Previously selected voice is no longer installed on this device."
                  : "No active voice selected."}
            </p>
          </div>
          <span
            className={`speech-status-badge ${
              !ttsState.supported || ttsState.voices.length === 0
                ? "speech-status-badge--unavailable"
                : isSpeaking
                  ? "speech-status-badge--speaking"
                  : "speech-status-badge--ready"
            }`}
          >
            {!ttsState.supported
              ? "Unavailable"
              : isSpeaking
                ? "Speaking"
                : ttsState.voices.length === 0
                  ? "No Voices"
                  : "Available"}
          </span>
        </div>

        {ttsState.errorMessage && (
          <p className="speech-feedback speech-feedback--error">
            {ttsState.errorMessage}
          </p>
        )}
        {ttsState.selectedVoiceMissing && !ttsState.errorMessage && (
          <p className="speech-feedback speech-feedback--warn">
            Your saved voice is unavailable. Select an available voice below.
          </p>
        )}
      </section>

      <section className="speech-card">
        <div className="speech-card-header">
          <div>
            <h3 className="speech-card-title">Voice Selection</h3>
            <p className="speech-card-desc">
              {ttsState.voices.length > 0
                ? `${ttsState.voices.length} OS voices available on this device.`
                : "No OS voices detected."}
            </p>
          </div>
          <button
            type="button"
            className="speech-secondary-btn"
            onClick={() => void handleRefresh()}
            disabled={!ttsState.supported || refreshing}
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {ttsState.voices.length === 0 ? (
          <p className="speech-empty-message">
            No speech voices are currently available on your system. Install an OS voice or language pack (such as English or Tamil) in Windows Settings → Time &amp; language → Speech, then click Refresh.
          </p>
        ) : (
          <>
            <input
              type="text"
              className="speech-voice-search"
              value={voiceFilter}
              onChange={(e) => setVoiceFilter(e.target.value)}
              placeholder={`Filter ${ttsState.voices.length} voices by name or language...`}
              aria-label="Filter installed voices"
            />
            <div className="speech-voices-list" role="radiogroup" aria-label="Available OS voices">
              {visibleVoices.map((voice) => {
                const isSelected =
                  ttsState.selectedVoice?.id === voice.id &&
                  !ttsState.selectedVoiceMissing;

                return (
                  <button
                    key={voice.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`speech-voice-row ${
                      isSelected ? "speech-voice-row--selected" : ""
                    }`}
                    onClick={() => handleSelectVoice(voice)}
                  >
                    <div className="speech-voice-info">
                      <span className="speech-voice-name">{voice.name}</span>
                      <div className="speech-voice-meta">
                        <span className="speech-voice-lang">{voice.lang}</span>
                        {voice.isDefault && (
                          <span className="speech-voice-tag">OS Default</span>
                        )}
                        {voice.isLocal && (
                          <span className="speech-voice-tag">Local</span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`speech-voice-indicator ${
                        isSelected ? "speech-voice-indicator--selected" : ""
                      }`}
                    >
                      {isSelected ? "Selected" : "Select"}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      <section className="speech-card">
        <div className="speech-card-header">
          <div>
            <h3 className="speech-card-title">Test Voice</h3>
            <p className="speech-card-desc">
              Preview how the selected voice sounds with a short sentence.
            </p>
          </div>
        </div>

        <div className="speech-test-row">
          <input
            type="text"
            className="speech-test-input"
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            placeholder={DEFAULT_TEST_SENTENCE}
            aria-label="Test sentence"
          />
          <button
            type="button"
            className="speech-primary-btn"
            onClick={handleTestVoice}
            disabled={!ttsState.supported || ttsState.voices.length === 0}
          >
            Test Voice
          </button>
          {isSpeaking && (
            <button
              type="button"
              className="speech-secondary-btn"
              onClick={handleStopSpeech}
            >
              Stop
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
