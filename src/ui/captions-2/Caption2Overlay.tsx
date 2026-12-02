import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./Caption2Overlay.css";

export const Caption2Overlay: React.FC = () => {
  const [text, setText] = useState("");

  useEffect(() => {
    console.log("[Caption2 Overlay] Mounting...");
    
    // Force show the window immediately
    invoke("show_caption2_window")
      .then(() => console.log("[Caption2 Overlay] Window shown"))
      .catch((err) => console.error("[Caption2 Overlay] Failed to show:", err));
    
    // Send test text after window is ready
    setTimeout(() => {
      const testText = "Hello! This is Caption 2 testing.";
      setText(testText);
      console.log("[Caption2 Overlay] Setting test text:", testText);
      
      // Also send via Rust command in case event listener isn't working
      invoke("set_caption2_text", { text: testText })
        .then(() => console.log("[Caption2 Overlay] Text sent via Rust"))
        .catch((err) => console.error("[Caption2 Overlay] Rust text failed:", err));
    }, 500);
  }, []);

  return (
    <div className="c2-overlay">
      {text && <p className="c2-text">{text}</p>}
    </div>
  );
};

export default Caption2Overlay;
