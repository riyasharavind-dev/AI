import React from "react";

interface AudioWaveformProps {
  level: number;
  visible: boolean;
}

const BAR_WEIGHTS = [0.48, 0.85, 1.0, 0.78, 0.52];

export const AudioWaveform: React.FC<AudioWaveformProps> = ({ level, visible }) => {
  return (
    <div
      className={`island-waveform ${visible ? "island-waveform--visible" : ""}`}
      aria-hidden="true"
    >
      {BAR_WEIGHTS.map((weight, index) => {
        const heightPx = visible
          ? Math.round(4 + Math.min(1, level * weight) * 14)
          : 4;

        return (
          <span
            key={index}
            className="island-waveform-bar"
            style={{
              height: `${heightPx}px`,
              transitionDelay: `${index * 15}ms`,
            }}
          />
        );
      })}
    </div>
  );
};
