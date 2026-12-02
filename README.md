# FRIDAY — Personal AI Desktop Assistant

**FRIDAY** is a lightweight, modular personal AI desktop assistant built for **Windows** using **Tauri 2, React, TypeScript, Rust, and Node.js**.

Rather than functioning as a conventional browser chatbot, FRIDAY lives on your desktop as a minimal floating **Dynamic Island** paired with a separated local intelligence backend, native operating-system Text-to-Speech (TTS), and a click-through **Cinematic Live Captions** overlay.

> **Current Platform Target:** Windows Desktop (x64). Cross-platform expansion (macOS, Linux, Android) and cloud synchronization are planned for future milestones.

---

## Features

### Implemented
- **FRIDAY Dynamic Island (`src/ui/island/`):**
  - Compact `180px × 48px` solid dark (`#101010`) pill that stays above normal desktop windows.
  - Inline prompt input (`Enter` to submit, `Escape` or `×` to collapse) that expands cleanly to show the submitted prompt, loading state, and response.
  - Live microphone capture with an animated audio waveform when sound is detected; clicking the mic button mutes and completely stops audio capture.
  - Native Windows right-click context menu (**Settings**, **Exit**) and `Ctrl + S` shortcut (when the Island is focused) to open Settings.
  - Locked against accidental dragging during normal use; dragging is enabled only when **Settings → Appearance → Position** is open.
- **Local Intelligence Backend & Gemini Integration (`backend/`):**
  - Independent local HTTP server (`http://127.0.0.1:4321`) auto-started and managed by the Tauri Rust host.
  - Provider-independent `AIProvider` abstraction (`backend/ai/types.ts`) and core coordinator (`backend/core/intelligence.ts`).
  - Google Gemini REST API (`v1beta`) integration with `.env` API key storage (never exposed to the frontend), dynamic paginated model discovery (`models`), and bounded exponential-backoff retries for transient timeouts or server overload (`5xx`).
  - Manual model management where all discovered models start **OFF** by default and only explicitly enabled models are used.
- **Native Text-to-Speech (`src/features/speech/`):**
  - Uses WebView2's native Windows speech synthesis (`window.speechSynthesis`) with installed OS voices (including any installed Windows language packs such as Tamil).
  - Skips reading raw code blocks aloud (speaks `"Your code is ready."` while keeping full code visible in the Island), strips Markdown symbols, and summarizes overly long responses.
- **Cinematic Live Captions (`src/features/captions/`, `src/ui/captions/`, `src-tauri/src/captions.rs`):**
  - Separate transparent, borderless, always-on-top, natively click-through (`set_ignore_cursor_events(true)`) desktop overlay window.
  - Splits long responses into short, single-line movie-style phrases with real-time word highlighting (`onboundary` events with weighted timing fallback when a voice does not emit boundaries).
  - Positioned relative to physical monitor bounds (independent of Windows taskbar location) with configurable distance from the bottom edge.
- **Settings Window (`src/ui/settings/`):**
  - **Appearance → Position:** 6 screen anchor presets, live desktop dragging, and X/Y coordinate persistence.
  - **Intelligence → API Connector:** Connect/update/disconnect Gemini API key and toggle individual discovered models ON/OFF.
  - **Speech → Speech & Voice:** Refresh and select installed OS voices, view speech status, and test/stop sample speech.
  - **Speech → Captions:** Enable/disable captions, edit live desktop preview Sample Text, adjust distance from the bottom edge, text size/font, word highlight style/colors, Show Caption Box ON/OFF, completion behaviour, and Save/Cancel/Reset.

### Partially Implemented
- **Voice Input (Audio Activity Only):** Real-time microphone capture and RMS sound-level waveform visualization work on the Island, but captured audio is not yet transcribed into prompts.

### Planned
- Speech-to-Text (STT) and wake-word detection.
- Multi-provider AI routing with automatic key/provider fallback.
- Persistent conversation memory and NestJS/Supabase backend hosting.
- macOS, Linux, and Android support.

---

## Technology Stack

| Layer | Technology | Version / Details |
| :--- | :--- | :--- |
| **Desktop Host** | Tauri | `2` (`@tauri-apps/api`, `@tauri-apps/cli`, `tauri-plugin-opener`) |
| **Native Integration** | Rust | Edition `2024` (`serde`, `serde_json`) |
| **Frontend UI** | React + TypeScript | `react ^19.1.0`, `typescript ~6.0.3` |
| **Build Tool** | Vite | `^8.0.16` (`@vitejs/plugin-react ^6.0.2`) |
| **Styling** | CSS | Modular per-feature stylesheets |
| **Local Backend** | Node.js | Native TypeScript execution (`backend/server.ts`), built-in `node:http` & `fetch` |
| **AI Provider** | Google Gemini API | `generativelanguage.googleapis.com/v1beta` |
| **Speech & Captions** | Windows WebView2 Speech API + Tauri Multi-Window | `window.speechSynthesis` + dedicated `"captions"` overlay window |
| **Package Manager** | pnpm | Workspace package management |

---

## Architecture Diagrams

### 1. High-Level Architecture

```mermaid
flowchart LR
    User["User (Prompt / Click / Settings)"] --> Island["FRIDAY Island Window (React + TS)"]
    Island -->|"POST /api/ai/prompt"| Backend["Local Backend Server (127.0.0.1:4321)"]
    Settings["Settings Window (React + TS)"] -->|"API Key & Model Toggles"| Backend
    Backend --> Core["Intelligence Coordinator (backend/core)"]
    Core --> Gemini["Gemini Provider (backend/ai/providers/gemini)"]
    Gemini -->|"REST v1beta + .env Key"| GeminiAPI["Google Gemini API"]
    GeminiAPI -->|"Generated Text / Models"| Gemini
    Gemini --> Backend
    Backend -->|"Response JSON"| Island
    Island -->|"Formatted Text"| TTS["Native TTS Manager (window.speechSynthesis)"]
    TTS -->|"Speech Events"| Captions["Caption Manager & Sync"]
    Captions -->|"Tauri IPC + Events"| Overlay["Desktop Caption Overlay Window"]
```

**Explanation:** The Island and Settings windows communicate with the local Node.js backend over HTTP (`127.0.0.1:4321`). All Gemini API calls and `.env` key handling stay isolated in the backend, while spoken responses flow from the Island through `ttsManager` to `captionManager` and the independent `"captions"` desktop overlay.

---

### 2. Desktop Application Architecture

```mermaid
flowchart TD
    subgraph TauriHost["Tauri 2 Rust Host (src-tauri)"]
        Lib["lib.rs (App Lifecycle, Menu, Backend Spawner)"]
        Pos["position.rs (Island Multi-Monitor Positioning)"]
        CapRust["captions.rs (Click-Through Overlay & State Store)"]
    end

    subgraph Windows["Multi-Window WebView2 UI (src)"]
        MainWin["main Window: Island.tsx"]
        SettingsWin["settings Window: Settings.tsx"]
        CaptionWin["captions Window: CaptionOverlay.tsx"]
    end

    subgraph Features["Frontend Feature Modules (src/features)"]
        Speech["speech/ (ttsManager, voiceProvider, speechFormatter)"]
        Captions["captions/ (captionManager, captionSync, captionSettings)"]
    end

    Lib --> MainWin
    Lib --> SettingsWin
    CapRust --> CaptionWin
    Pos --> MainWin
    MainWin --> Speech
    MainWin --> Captions
    SettingsWin -->|"Tauri Events & localStorage"| Captions
    SettingsWin -->|"Tauri Events & localStorage"| Speech
    Captions -->|"invoke show/reposition/hide"| CapRust
```

**Explanation:** Tauri manages three independent WebView2 windows (`main` for the Island, `settings` for configuration, and `captions` for desktop subtitles) plus the local Node.js backend child process. Rust handles native Windows menus, multi-monitor clamping, and click-through window flags (`set_ignore_cursor_events`).

---

### 3. Speech and Caption Flow

```mermaid
sequenceDiagram
    participant Island as Island.tsx
    participant Formatter as speech-formatter.ts
    participant TTS as tts-manager.ts
    participant CapMgr as caption-manager.ts
    participant Sync as caption-sync.ts
    participant Rust as captions.rs
    participant Overlay as CaptionOverlay.tsx

    Island->>Formatter: speakResponse(aiText)
    Formatter-->>TTS: Clean speech text / "Your code is ready."
    TTS->>TTS: window.speechSynthesis.speak(utterance)
    TTS-->>CapMgr: emitProgress({ type: "start", text })
    CapMgr->>Sync: segmentCaptionPhrases(text) & start()
    CapMgr->>Rust: set_caption_state(phrase 0)
    CapMgr->>Rust: show_captions_overlay(bottomOffset, maxWidth)
    Rust->>Overlay: friday://caption-hydrate-state + win.show()
    loop During Speech
        TTS-->>CapMgr: emitProgress({ type: "boundary", charIndex })
        CapMgr->>Sync: handleBoundary(charIndex)
        Sync-->>CapMgr: { phraseIndex, wordIndex }
        CapMgr->>Overlay: friday://caption-state (active phrase & word)
    end
    TTS-->>CapMgr: emitProgress({ type: "end" })
    CapMgr->>Rust: hide_captions_overlay() (per completion preference)
```

**Explanation:** AI responses are cleaned by `speech-formatter.ts` before `tts-manager.ts` starts native OS speech. `caption-manager.ts` segments the spoken text into single-line phrases, updates the Rust state store and `"captions"` overlay window, and advances the highlighted word via `onboundary` events (or a weighted timing fallback if an OS voice does not emit boundary events).

---

### 4. Project Folder Structure

```mermaid
flowchart TD
    Root["AI/ (Project Root)"]
    Root --> Backend["backend/ (Local Node.js API & AI)"]
    Root --> Src["src/ (React + TypeScript Frontend)"]
    Root --> Tauri["src-tauri/ (Rust Native Host & Config)"]
    Root --> EnvEx[".env.example (Environment Template)"]

    Backend --> Api["api/ (HTTP Routes & Contracts)"]
    Backend --> Core["core/ (.env Config & Intelligence Coordinator)"]
    Backend --> AI["ai/providers/gemini/ (Gemini Client & Model Service)"]

    Src --> ApiClient["api/fridayBackend.ts"]
    Src --> Features["features/ (speech/ & captions/)"]
    Src --> UI["ui/ (island/, settings/, captions/)"]

    Tauri --> RustSrc["src/ (lib.rs, position.rs, captions.rs)"]
    Tauri --> Caps["capabilities/default.json"]
    Tauri --> Conf["tauri.conf.json"]
```

**Explanation:** Responsibilities are split cleanly between the frontend UI (`src/ui/`), reusable frontend feature engines (`src/features/`), the local AI backend (`backend/`), and Tauri's native Windows integration (`src-tauri/`).

---

## Windows Installation Guide

### Prerequisites

Before setting up FRIDAY on a Windows 10 or Windows 11 machine, install:

1. **Node.js** (v22.6+ or v24+ recommended, with native TypeScript execution for `backend/server.ts`): [nodejs.org](https://nodejs.org/)
2. **pnpm**: Install via `npm install -g pnpm` or Corepack (`corepack enable`). See [pnpm.io/installation](https://pnpm.io/installation)
3. **Rust & Cargo** (`x86_64-pc-windows-msvc` toolchain): [rustup.rs](https://rustup.rs/)
4. **Microsoft C++ Build Tools (MSVC)** & **Windows 10/11 SDK**: Install "Desktop development with C++" from [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
5. **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11): [WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
6. **Git**: [git-scm.com](https://git-scm.com/)

### Step 1 — Clone the Repository

```powershell
git clone https://github.com/riyasharavind-dev/AI.git
cd AI
```

### Step 2 — Open the Project

Open the cloned `AI` folder in Visual Studio Code or your preferred editor:

```powershell
code .
```

### Step 3 — Install Dependencies

```powershell
pnpm install
```

### Step 4 — Configure Environment Variables

Create a `.env` file in the project root by copying `.env.example`:

```powershell
Copy-Item .env.example .env
```

Available environment variables in `.env`:

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes (for AI) | Empty | Google Gemini API key (can also be saved via **Settings → Intelligence → API Connector**) |
| `FRIDAY_BACKEND_HOST` | No | `127.0.0.1` | Host interface for the local backend server |
| `FRIDAY_BACKEND_PORT` | No | `4321` | Port for the local backend server |
| `GEMINI_TIMEOUT_MS` | No | `45000` | Timeout in milliseconds for Gemini prompt generation |
| `GEMINI_DISCOVERY_TIMEOUT_MS` | No | `20000` | Timeout in milliseconds for Gemini model discovery |

> Never commit your `.env` file or share your `GEMINI_API_KEY`.

### Step 5 — Run FRIDAY in Development Mode

```powershell
pnpm tauri dev
```

This starts Vite (`http://localhost:1420`), launches the FRIDAY desktop application, and automatically starts the local Node.js backend (`backend/server.ts`) if port `4321` is not already in use.

*(Optional: you can also run the backend standalone with `pnpm backend`.)*

### Step 6 — Build the Windows Application

```powershell
pnpm tauri build
```

Generated Windows outputs are placed under `src-tauri/target/release/` (for example `src-tauri/target/release/tauri-app.exe` and bundle installers under `src-tauri/target/release/bundle/`). To build only the executable without an installer bundle:

```powershell
pnpm tauri build --no-bundle
```

---

## How to Use FRIDAY

### A. Starting FRIDAY
Launch FRIDAY (via `pnpm tauri dev` or the built executable). The compact **FRIDAY Island** pill appears at its saved screen position (Top Centre by default).

### B. Using the FRIDAY Island
- **Ask a question:** Click the `Ask FRIDAY...` input inside the Island, type your prompt, and press `Enter`. The Island expands to show your prompt, a thinking indicator, and FRIDAY's response. Press `Escape` or click `×` to collapse back to the compact pill.
- **Microphone toggle:** Click the microphone icon on the left of the Island to toggle between active (blue) and muted (gray). When active and sound is detected, an audio waveform animates beside the icon. When muted, microphone capture stops completely.
- **Stop speech:** While FRIDAY is reading a response aloud, click **Stop speaking** inside the expanded Island.

### C. Opening Settings
- **Right-click** anywhere on the FRIDAY Island and select **Settings** (or **Exit** to close FRIDAY and release all resources).
- Or click the Island and press **`Ctrl + S`**.

### D. Configuring Gemini (Settings → Intelligence → API Connector)
1. Paste your Google Gemini API key into the input field and click **Connect**.
2. FRIDAY validates the key, saves it to your local `.env` file, and dynamically fetches all models available to your key.
3. All discovered models start **OFF** by default. Toggle **ON** the specific text-generation model(s) you want FRIDAY to use.
4. Use **Refresh** to re-fetch models or **Disconnect** to remove the saved key.

### E. Positioning the Island (Settings → Appearance → Position)
- Click any of the 6 screen presets (**Top Left**, **Top Centre**, **Top Right**, **Bottom Left**, **Bottom Centre**, **Bottom Right**).
- Or, while **Position** settings is open, drag the Island directly anywhere on your desktop (or enter exact X/Y pixel coordinates and click **Apply**). Outside of Position settings, the Island stays locked in place.

### F. Speech & Voice (Settings → Speech → Speech & Voice)
- View all installed Windows voices and their language tags (including Tamil if a Tamil Windows voice pack is installed).
- Click a voice to select it, click **Refresh** if you install a new OS voice pack, and use **Test Voice** / **Stop** to preview it.

### G. Live Captions (Settings → Speech → Captions)
- Toggle **General → Enable Live Captions** ON/OFF.
- Edit **Sample Text** to preview single-line subtitles directly on your desktop (the overlay is click-through and stays horizontally centered).
- Adjust **Distance from Bottom Edge**, **Text Size**, **Font Family**, **Word Highlight** style/colors, **Show Caption Box** (background/transparency/radius/padding/border/shadow), and **After Speech Completes** behaviour.
- Click **Save** to persist changes, **Cancel** to revert unsaved edits, or **Reset** to restore defaults.

---

## Troubleshooting

- **Application does not launch (`pnpm tauri dev` fails):**
  - Confirm `node -v`, `pnpm -v`, `rustc --version`, and `cargo tauri --version` all work in PowerShell, and that Microsoft C++ Build Tools + Windows SDK are installed.
- **"Cannot reach FRIDAY backend service":**
  - Ensure Node.js (`node`) is on your `PATH` and port `4321` is not blocked or occupied. You can test the backend directly by running `pnpm backend`.
- **"No Gemini models enabled" or invalid API key:**
  - Open **Settings → Intelligence → API Connector**, connect a valid Gemini API key, and toggle at least one eligible (`generateContent`) model **ON**.
- **Voice output does not work:**
  - Open **Settings → Speech → Speech & Voice** and check **Speech Status**. If no voices appear, install a speech voice/language pack in **Windows Settings → Time & language → Speech**, then click **Refresh**.
- **Captions do not appear:**
  - Check **Settings → Speech → Captions** and verify **General** is enabled and **Save** was clicked. Confirm a voice is working in **Speech & Voice**.

---

## Screenshots

*No application screenshots are currently included in this repository. Screenshots of the FRIDAY Island, Settings, and Live Captions overlay can be added here in a future update.*
