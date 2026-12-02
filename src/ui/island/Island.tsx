import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { sendIntelligencePrompt } from "../../api/fridayBackend";
import { captionManager } from "../../features/captions";
import { ttsManager, type TtsState } from "../../features/speech";
import { AudioWaveform } from "./components/AudioWaveform";
import { MicButton } from "./components/MicButton";
import { useMicrophone } from "./hooks/useMicrophone";
import "./Island.css";

const COMPACT_WINDOW_SIZE = new LogicalSize(220, 64);
const EXPANDED_WINDOW_SIZE = new LogicalSize(400, 240);

export const Island: React.FC = () => {
  const {
    status,
    errorMessage,
    audioLevel,
    isSoundDetected,
    toggleMute,
    stopCapture,
  } = useMicrophone();

  const [promptInput, setPromptInput] = useState("");
  const [submittedPrompt, setSubmittedPrompt] = useState<string | null>(null);
  const [responseText, setResponseText] = useState<string | null>(null);
  const [responseModel, setResponseModel] = useState<string | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isDraggable, setIsDraggable] = useState(false);
  const [ttsState, setTtsState] = useState<TtsState>(() => ttsManager.getState());

  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevExpandedRef = useRef<boolean>(false);
  const isExpanded =
    submittedPrompt !== null ||
    isLoading ||
    responseText !== null ||
    promptError !== null;

  useEffect(() => {
    document.documentElement.classList.add("island-mode");
    return () => {
      document.documentElement.classList.remove("island-mode");
    };
  }, []);

  useEffect(() => {
    if (prevExpandedRef.current === isExpanded) return;
    prevExpandedRef.current = isExpanded;

    const win = getCurrentWindow();
    if (isExpanded) {
      void win.setSize(EXPANDED_WINDOW_SIZE).catch((err) => {
        console.error("[FRIDAY Island] Failed to expand window:", err);
      });
      return;
    }

    const timer = window.setTimeout(() => {
      void win.setSize(COMPACT_WINDOW_SIZE).catch((err) => {
        console.error("[FRIDAY Island] Failed to collapse window:", err);
      });
    }, 190);
    return () => clearTimeout(timer);
  }, [isExpanded]);

  useEffect(() => {
    const unsubscribe = ttsManager.subscribe(setTtsState);
    const uninitCaptions = captionManager.init();
    void ttsManager.refreshVoices();

    const unlistenPromise = listen("friday://prepare-exit", () => {
      ttsManager.stop();
      captionManager.hideImmediately();
      stopCapture();
    });

    const handleBeforeUnload = () => {
      ttsManager.stop();
      captionManager.hideImmediately();
      stopCapture();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void invoke("open_settings").catch((err) => {
          console.error("[FRIDAY Island] Failed to open settings:", err);
        });
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);

    const unlistenDragMode = listen<boolean>("friday://island-drag-mode", (event) => {
      setIsDraggable(Boolean(event.payload));
    });

    const unlistenSettingsClosed = listen("friday://settings-closed", () => {
      setIsDraggable(false);
    });

    return () => {
      unsubscribe();
      uninitCaptions();
      ttsManager.stop();
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("keydown", handleGlobalKeyDown);
      void unlistenPromise.then((unlisten) => unlisten());
      void unlistenDragMode.then((unlisten) => unlisten());
      void unlistenSettingsClosed.then((unlisten) => unlisten());
    };
  }, [stopCapture]);

  const collapseResponse = useCallback(() => {
    ttsManager.stop();
    setSubmittedPrompt(null);
    setResponseText(null);
    setResponseModel(null);
    setPromptError(null);
    setIsLoading(false);
  }, []);

  const handleSubmitPrompt = async () => {
    const trimmed = promptInput.trim();
    if (!trimmed || isLoading) return;

    ttsManager.stop();
    setPromptInput("");
    setSubmittedPrompt(trimmed);
    setResponseText(null);
    setResponseModel(null);
    setPromptError(null);
    setIsLoading(true);

    try {
      const result = await sendIntelligencePrompt(trimmed);
      setResponseText(result.response);
      setResponseModel(result.model);
      void ttsManager.speakResponse(result.response);
    } catch (err) {
      setPromptError(
        err instanceof Error ? err.message : "Failed to reach FRIDAY backend.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void handleSubmitPrompt();
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (isExpanded) {
        collapseResponse();
      } else {
        setPromptInput("");
        inputRef.current?.blur();
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggable || e.button !== 0) return;
    void getCurrentWindow().startDragging();
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    void invoke("show_island_context_menu").catch((err) => {
      console.error("Failed to open context menu:", err);
    });
  };

  const showWaveform = status === "active" && isSoundDetected;

  return (
    <div className="island-viewport" onContextMenu={handleContextMenu}>
      <div
        className={`island-pill ${isDraggable ? "island-pill--draggable" : ""} ${
          showWaveform ? "island-pill--waveform" : ""
        } ${isExpanded ? "island-pill--expanded-panel" : ""}`}
        onMouseDown={handleMouseDown}
        onContextMenu={handleContextMenu}
      >
        <div className="island-top-row">
          <MicButton
            status={status}
            errorMessage={errorMessage}
            onToggle={toggleMute}
          />
          {showWaveform && (
            <AudioWaveform level={audioLevel} visible={showWaveform} />
          )}
          <input
            ref={inputRef}
            type="text"
            className="island-prompt-input"
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            onKeyDown={handleInputKeyDown}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={handleContextMenu}
            placeholder="Ask FRIDAY..."
            aria-label="Ask FRIDAY"
            disabled={isLoading}
          />
          {isExpanded && (
            <button
              type="button"
              className="island-close-btn"
              onClick={collapseResponse}
              onMouseDown={(e) => e.stopPropagation()}
              title="Collapse"
              aria-label="Collapse response"
            >
              ×
            </button>
          )}
        </div>

        {isExpanded && (
          <div
            className="island-response-area"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {submittedPrompt && (
              <div className="island-submitted-prompt">{submittedPrompt}</div>
            )}
            {isLoading && (
              <div className="island-thinking">Thinking...</div>
            )}
            {promptError && (
              <div className="island-error-text">{promptError}</div>
            )}
            {responseText && (
              <div className="island-response-body">
                <div className="island-response-text">{responseText}</div>
                <div className="island-response-footer">
                  {responseModel && (
                    <span className="island-response-meta">{responseModel}</span>
                  )}
                  {ttsState.status === "speaking" && (
                    <button
                      type="button"
                      className="island-stop-speech-btn"
                      onClick={() => ttsManager.stop()}
                    >
                      Stop speaking
                    </button>
                  )}
                </div>
                {ttsState.status === "error" && ttsState.errorMessage && (
                  <div className="island-speech-note">{ttsState.errorMessage}</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Island;
