import React from "react";
import type { CaptionPreferences, CaptionWordToken } from "../../features/captions";
import "./CaptionView.css";

interface CaptionViewProps {
  tokens: CaptionWordToken[];
  activeWordIndex: number;
  preferences: CaptionPreferences;
  visible?: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace("#", "").trim();
  if (cleaned.length === 3) {
    const r = Number.parseInt(cleaned[0] + cleaned[0], 16);
    const g = Number.parseInt(cleaned[1] + cleaned[1], 16);
    const b = Number.parseInt(cleaned[2] + cleaned[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (cleaned.length === 6) {
    const r = Number.parseInt(cleaned.slice(0, 2), 16);
    const g = Number.parseInt(cleaned.slice(2, 4), 16);
    const b = Number.parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(10, 11, 15, ${alpha})`;
}

export const CaptionView: React.FC<CaptionViewProps> = ({
  tokens,
  activeWordIndex,
  preferences,
  visible = true,
}) => {
  const showBox = preferences.backgroundVisible;

  const containerStyle: React.CSSProperties = {
    maxWidth: `${preferences.maxWidth}px`,
    textAlign: "center",
    fontFamily: preferences.fontFamily,
    fontSize: `${preferences.textSize}px`,
    fontWeight: preferences.fontWeight,
    color: "#ffffff",
    backgroundColor: showBox
      ? hexToRgba(preferences.backgroundColor, preferences.backgroundOpacity)
      : "transparent",
    borderRadius: showBox ? `${preferences.cornerRadius}px` : "0px",
    padding: showBox
      ? `${preferences.boxPadding}px ${Math.round(preferences.boxPadding * 1.4)}px`
      : "4px 8px",
    border:
      showBox && preferences.boxBorder
        ? "1px solid rgba(255, 255, 255, 0.1)"
        : "none",
    boxShadow:
      showBox && preferences.boxShadow
        ? "0 10px 30px rgba(0, 0, 0, 0.42)"
        : "none",
    backdropFilter: showBox ? "blur(12px)" : "none",
  };

  const highlightBg = hexToRgba(
    preferences.highlightColor,
    preferences.highlightIntensity,
  );

  return (
    <div
      className={`caption-box ${visible ? "caption-box--visible" : "caption-box--hidden"}`}
      style={containerStyle}
    >
      {tokens.map((token, index) => {
        const isActive = index === activeWordIndex;
        const wordStyle: React.CSSProperties = isActive
          ? {
              color: "#ffffff",
              backgroundColor:
                preferences.highlightStyle === "pill" ||
                preferences.highlightStyle === "soft"
                  ? highlightBg
                  : "transparent",
              borderBottom:
                preferences.highlightStyle === "underline"
                  ? `2px solid ${preferences.highlightColor}`
                  : undefined,
              textShadow:
                preferences.highlightStyle === "glow"
                  ? `0 0 12px ${preferences.highlightColor}`
                  : undefined,
            }
          : {};

        return (
          <React.Fragment key={`${token.start}-${index}`}>
            <span
              className={`caption-word ${
                isActive
                  ? `caption-word--active caption-word--${preferences.highlightStyle}`
                  : ""
              } ${preferences.highlightAnimation ? "caption-word--animated" : ""}`}
              style={wordStyle}
            >
              {token.text}
            </span>
            {index < tokens.length - 1 ? " " : ""}
          </React.Fragment>
        );
      })}
    </div>
  );
};
