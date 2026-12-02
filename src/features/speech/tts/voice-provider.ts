export interface NativeVoice {
  id: string;
  name: string;
  lang: string;
  isDefault: boolean;
  isLocal: boolean;
}

export interface VoiceProvider {
  isSupported(): boolean;
  getVoices(): NativeVoice[];
  refreshVoices(): Promise<NativeVoice[]>;
  getRawVoiceById(voiceId: string): SpeechSynthesisVoice | null;
  subscribeVoicesChanged(listener: (voices: NativeVoice[]) => void): () => void;
}

function mapVoice(voice: SpeechSynthesisVoice): NativeVoice {
  return {
    id: voice.voiceURI,
    name: voice.name,
    lang: voice.lang,
    isDefault: voice.default,
    isLocal: voice.localService,
  };
}

class WebSpeechVoiceProvider implements VoiceProvider {
  isSupported(): boolean {
    return (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof SpeechSynthesisUtterance !== "undefined"
    );
  }

  getVoices(): NativeVoice[] {
    if (!this.isSupported()) return [];
    return window.speechSynthesis.getVoices().map(mapVoice);
  }

  async refreshVoices(): Promise<NativeVoice[]> {
    if (!this.isSupported()) return [];

    const immediate = this.getVoices();
    if (immediate.length > 0) {
      return immediate;
    }

    return new Promise<NativeVoice[]>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.speechSynthesis.removeEventListener("voiceschanged", onChanged);
        resolve(this.getVoices());
      };

      const onChanged = () => finish();
      window.speechSynthesis.addEventListener("voiceschanged", onChanged);
      setTimeout(finish, 600);
    });
  }

  getRawVoiceById(voiceId: string): SpeechSynthesisVoice | null {
    if (!this.isSupported()) return null;
    return (
      window.speechSynthesis.getVoices().find((v) => v.voiceURI === voiceId) ??
      null
    );
  }

  subscribeVoicesChanged(
    listener: (voices: NativeVoice[]) => void,
  ): () => void {
    if (!this.isSupported()) return () => {};

    const handler = () => {
      listener(this.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", handler);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", handler);
    };
  }
}

export const voiceProvider: VoiceProvider = new WebSpeechVoiceProvider();
