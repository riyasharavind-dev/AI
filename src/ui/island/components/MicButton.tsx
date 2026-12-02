import React from "react";
import type { MicStatus } from "../hooks/useMicrophone";

interface MicButtonProps {
  status: MicStatus;
  errorMessage: string | null;
  onToggle: () => void;
}

export const MicButton: React.FC<MicButtonProps> = ({
  status,
  errorMessage,
  onToggle,
}) => {
  const isMuted = status === "muted";
  const isError = status === "error";

  const title = isError
    ? errorMessage ?? "Microphone error (click to retry)"
    : isMuted
      ? "Microphone muted (click to unmute)"
      : "Microphone active (click to mute)";

  return (
    <button
      type="button"
      className={`island-mic-btn island-mic-btn--${status}`}
      onClick={onToggle}
      onMouseDown={(e) => e.stopPropagation()}
      title={title}
      aria-label={title}
      aria-pressed={!isMuted && !isError}
    >
      {isMuted || isError ? (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="2" y1="2" x2="22" y2="22" />
          <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
          <path d="M5 10v2a7 7 0 0 0 12 5" />
          <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
          <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      ) : (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      )}
    </button>
  );
};
