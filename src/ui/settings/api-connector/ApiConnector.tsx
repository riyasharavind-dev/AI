import React, { useEffect, useState } from "react";
import {
  connectGemini,
  disconnectGemini,
  getGeminiStatus,
  refreshGeminiModels,
  toggleGeminiModel,
  type DiscoveredModel,
} from "../../../api/fridayBackend";
import "./api-connector.css";

export const ApiConnector: React.FC = () => {
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [connected, setConnected] = useState(false);
  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [modelFilter, setModelFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void getGeminiStatus()
      .then((status) => {
        setConnected(status.connected);
        setModels(status.models);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setError("Please enter a Gemini API key.");
      return;
    }

    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const status = await connectGemini(trimmed);
      setConnected(status.connected);
      setModels(status.models);
      setApiKeyInput("");
      setNotice("Gemini API key saved to .env and models discovered.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const status = await disconnectGemini();
      setConnected(status.connected);
      setModels(status.models);
      setNotice("Gemini API key disconnected.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefresh = async () => {
    setError(null);
    setNotice(null);
    setRefreshing(true);

    try {
      const status = await refreshGeminiModels();
      setConnected(status.connected);
      setModels(status.models);
      setNotice("Model list refreshed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleModel = async (model: DiscoveredModel) => {
    if (!model.eligible) return;
    setError(null);

    try {
      const status = await toggleGeminiModel(model.id, !model.enabled);
      setModels(status.models);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const enabledCount = models.filter((m) => m.eligible && m.enabled).length;
  const normalizedFilter = modelFilter.trim().toLowerCase();
  const visibleModels = normalizedFilter
    ? models.filter(
        (m) =>
          m.displayName.toLowerCase().includes(normalizedFilter) ||
          m.name.toLowerCase().includes(normalizedFilter) ||
          m.description.toLowerCase().includes(normalizedFilter),
      )
    : models;

  return (
    <div className="connector-page">
      <header className="connector-header">
        <h2 className="connector-title">API Connector</h2>
        <p className="connector-subtitle">
          Connect FRIDAY to Google Gemini and manage dynamically discovered models.
        </p>
      </header>

      <section className="connector-card">
        <div className="connector-card-header">
          <div>
            <h3 className="connector-card-title">Gemini API</h3>
            <p className="connector-card-desc">
              Your key is stored locally in <code>.env</code> on the backend and is never exposed to the UI.
            </p>
          </div>
          <span
            className={`connector-status-badge ${
              connected
                ? "connector-status-badge--connected"
                : "connector-status-badge--disconnected"
            }`}
          >
            {loading ? "Checking..." : connected ? "Connected" : "Not Connected"}
          </span>
        </div>

        <form className="connector-key-form" onSubmit={(e) => void handleConnect(e)}>
          <input
            type="password"
            className="connector-key-input"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={
              connected
                ? "Enter a new Gemini API key to update..."
                : "Enter your Gemini API key..."
            }
            autoComplete="off"
            disabled={submitting}
          />
          <button
            type="submit"
            className="connector-primary-btn"
            disabled={submitting || !apiKeyInput.trim()}
          >
            {submitting ? "Connecting..." : connected ? "Update Key" : "Connect"}
          </button>
          {connected && (
            <button
              type="button"
              className="connector-secondary-btn"
              onClick={() => void handleDisconnect()}
              disabled={submitting}
            >
              Disconnect
            </button>
          )}
        </form>

        {error && <p className="connector-feedback connector-feedback--error">{error}</p>}
        {notice && <p className="connector-feedback connector-feedback--notice">{notice}</p>}
      </section>

      <section className="connector-card">
        <div className="connector-card-header">
          <div>
            <h3 className="connector-card-title">Available Models</h3>
            <p className="connector-card-desc">
              {connected
                ? `${enabledCount} enabled out of ${models.length} discovered models.`
                : "Connect a Gemini API key to discover models available to your key."}
            </p>
          </div>
          {connected && (
            <button
              type="button"
              className="connector-secondary-btn"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          )}
        </div>

        {connected && models.length > 0 && (
          <>
            <input
              type="text"
              className="connector-model-search"
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              placeholder={`Filter ${models.length} discovered models...`}
              aria-label="Filter discovered models"
            />
            <div className="connector-models-list">
              {visibleModels.map((model) => {
                const isEnabled = model.eligible && model.enabled;
                const statusLabel = !model.eligible
                  ? "Unavailable"
                  : isEnabled
                    ? "ON"
                    : "OFF";
                const statusClass = !model.eligible
                  ? "connector-model-status--unavailable"
                  : isEnabled
                    ? "connector-model-status--enabled"
                    : "connector-model-status--disabled";

                return (
                  <div
                    key={model.id}
                    className={`connector-model-row ${
                      !model.eligible
                        ? "connector-model-row--ineligible"
                        : isEnabled
                          ? "connector-model-row--enabled"
                          : "connector-model-row--disabled"
                    }`}
                  >
                    <div className="connector-model-info">
                      <div className="connector-model-name-line">
                        <span className="connector-model-name">{model.displayName}</span>
                        <span className="connector-model-id">{model.name}</span>
                      </div>
                      {model.description && (
                        <p className="connector-model-desc">{model.description}</p>
                      )}
                      <div className="connector-model-meta">
                        {model.supportedMethods.map((method) => (
                          <span key={method} className="connector-method-tag">
                            {method}
                          </span>
                        ))}
                        {model.inputTokenLimit && (
                          <span className="connector-limit-tag">
                            In: {model.inputTokenLimit.toLocaleString()}
                          </span>
                        )}
                        {model.outputTokenLimit && (
                          <span className="connector-limit-tag">
                            Out: {model.outputTokenLimit.toLocaleString()}
                          </span>
                        )}
                        {!model.eligible && (
                          <span className="connector-ineligible-tag">
                            No generateContent
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="connector-model-controls">
                      <span className={`connector-model-status ${statusClass}`}>
                        {statusLabel}
                      </span>
                      <label
                        className="connector-switch"
                        title={
                          model.eligible
                            ? "Enable or disable model"
                            : "Model does not support text generation"
                        }
                      >
                        <input
                          type="checkbox"
                          checked={isEnabled}
                          disabled={!model.eligible}
                          onChange={() => void handleToggleModel(model)}
                        />
                        <span className="connector-switch-slider" />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
