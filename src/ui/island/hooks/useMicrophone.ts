import { useCallback, useEffect, useRef, useState } from "react";

export type MicStatus = "initializing" | "active" | "muted" | "error";

export interface MicrophoneState {
  isMuted: boolean;
  status: MicStatus;
  errorMessage: string | null;
  audioLevel: number;
  isSoundDetected: boolean;
  toggleMute: () => void;
  stopCapture: () => void;
}

const SOUND_THRESHOLD = 0.022;
const HANGOVER_MS = 320;

export function useMicrophone(): MicrophoneState {
  const [isMuted, setIsMuted] = useState(false);
  const [status, setStatus] = useState<MicStatus>("initializing");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isSoundDetected, setIsSoundDetected] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSoundTimeRef = useRef<number>(0);
  const lastLevelRef = useRef<number>(0);
  const lastDetectedRef = useRef<boolean>(false);

  const stopCapture = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    setAudioLevel(0);
    setIsSoundDetected(false);
  }, []);

  const startCapture = useCallback(async () => {
    stopCapture();
    setStatus("initializing");
    setErrorMessage(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setErrorMessage("Audio capture is not supported in this environment.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      streamRef.current = stream;

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const buffer = new Uint8Array(analyser.fftSize);
      setStatus("active");

      const tick = () => {
        if (!streamRef.current || !audioCtxRef.current) return;

        analyser.getByteTimeDomainData(buffer);
        let sumSquares = 0;
        for (let i = 0; i < buffer.length; i++) {
          const normalized = (buffer[i] - 128) / 128;
          sumSquares += normalized * normalized;
        }
        const rms = Math.sqrt(sumSquares / buffer.length);
        const scaled = Math.min(1, rms * 5.5);

        const now = performance.now();
        if (rms >= SOUND_THRESHOLD) {
          lastSoundTimeRef.current = now;
        }
        const detected = now - lastSoundTimeRef.current <= HANGOVER_MS;
        const nextLevel = detected ? Math.round(scaled * 20) / 20 : 0;

        if (detected !== lastDetectedRef.current) {
          lastDetectedRef.current = detected;
          setIsSoundDetected(detected);
        }

        if (nextLevel !== lastLevelRef.current) {
          lastLevelRef.current = nextLevel;
          setAudioLevel(nextLevel);
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopCapture();
      setStatus("error");

      if (err instanceof DOMException) {
        if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
          setErrorMessage("Microphone permission denied. Enable access in Windows Privacy settings.");
        } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
          setErrorMessage("No microphone device found.");
        } else if (err.name === "NotReadableError") {
          setErrorMessage("Microphone is currently in use by another application.");
        } else {
          setErrorMessage(err.message || "Unable to access microphone.");
        }
      } else {
        setErrorMessage("Unable to access microphone.");
      }
    }
  }, [stopCapture]);

  useEffect(() => {
    if (isMuted) {
      stopCapture();
      setStatus("muted");
      setErrorMessage(null);
      return;
    }

    void startCapture();
    return () => {
      stopCapture();
    };
  }, [isMuted, startCapture, stopCapture]);

  const toggleMute = useCallback(() => {
    if (status === "error" && !isMuted) {
      void startCapture();
      return;
    }
    setIsMuted((prev) => !prev);
  }, [isMuted, startCapture, status]);

  return {
    isMuted,
    status,
    errorMessage,
    audioLevel,
    isSoundDetected,
    toggleMute,
    stopCapture,
  };
}
