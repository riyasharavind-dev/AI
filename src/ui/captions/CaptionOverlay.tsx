import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import {
  CAPTION_READY_EVENT,
  CAPTION_STATE_EVENT,
  captionSettings,
  type CaptionOverlayState,
  type CaptionPreferences,
} from "../../features/captions";
import { captionLog } from "../../features/captions/caption-debug";
import { CaptionView } from "./CaptionView";
import "./CaptionOverlay.css";

const MODULE = "CaptionOverlay";

const EMPTY_STATE: CaptionOverlayState = {
  visible: false,
  isPreview: false,
  text: "",
  tokens: [],
  activeWordIndex: -1,
  isSpeaking: false,
};

export const CaptionOverlay: React.FC = () => {
  const [overlayState, setOverlayState] =
    useState<CaptionOverlayState>(EMPTY_STATE);
  const [prefs, setPrefs] = useState<CaptionPreferences>(() =>
    captionSettings.getEffectivePreferences(),
  );

  useEffect(() => {
    captionLog("info", MODULE, "component_mounted");
    document.documentElement.classList.add("captions-mode");
    return () => {
      captionLog("info", MODULE, "component_unmounted");
      document.documentElement.classList.remove("captions-mode");
    };
  }, []);

  useEffect(() => {
    const unsubPrefs = captionSettings.subscribe((nextPrefs) => {
      setPrefs(nextPrefs);
    });

    let active = true;
    let unlistenState: (() => void) | null = null;

    void (async () => {
      try {
        const unlisten = await listen<CaptionOverlayState>(
          CAPTION_STATE_EVENT,
          (event) => {
            if (active && event.payload) {
              setOverlayState(event.payload);
            }
          },
        );
        if (!active) {
          unlisten();
          return;
        }
        unlistenState = unlisten;

        const latestJson = await invoke<string | null>("get_caption_state").catch(
          () => null,
        );
        if (active && latestJson) {
          const parsed = JSON.parse(latestJson) as CaptionOverlayState;
          setOverlayState(parsed);
        }

        await emit(CAPTION_READY_EVENT, {});
      } catch (err) {
        captionLog("error", MODULE, "overlay_setup_failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();

    return () => {
      active = false;
      unsubPrefs();
      if (unlistenState) {
        unlistenState();
      }
    };
  }, []);

  const show =
    (prefs.enabled || overlayState.isPreview) &&
    overlayState.visible &&
    overlayState.tokens.length > 0;

  return (
    <div className="captions-overlay-viewport">
      {show && (
        <CaptionView
          tokens={overlayState.tokens}
          activeWordIndex={overlayState.activeWordIndex}
          preferences={prefs}
          visible={show}
        />
      )}
    </div>
  );
};

export default CaptionOverlay;
