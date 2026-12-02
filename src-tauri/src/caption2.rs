use std::sync::Mutex;
use tauri::{AppHandle, Emitter, LogicalPosition, Manager, WebviewUrl, WebviewWindowBuilder};

pub struct Caption2State {
    current_text: String,
}

impl Caption2State {
    pub fn new() -> Self {
        Self {
            current_text: String::new(),
        }
    }
}

fn ensure_caption2_window(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(win) = app.get_webview_window("caption2") {
        eprintln!("[Caption2] Window already exists");
        return Ok(win);
    }

    eprintln!("[Caption2] Creating new caption2 window");
    // Create full-screen transparent window positioned at bottom-center
    let result = WebviewWindowBuilder::new(
        app,
        "caption2",
        WebviewUrl::App("index.html?window=caption2".into()),
    )
    .title("FRIDAY Caption 2")
    .inner_size(1200.0, 80.0)  // Wide enough for most captions
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .shadow(false)
    .focused(false)
    .visible(false)
    .build()
    .map_err(|e| e.to_string())?;

    eprintln!("[Caption2] Window created successfully (label={})", result.label());
    Ok(result)
}

#[tauri::command]
pub fn show_caption2_window(app: AppHandle) -> Result<(), String> {
    let win = ensure_caption2_window(&app)?;
    
    // Position at bottom-center of primary monitor
    if let Some(monitor) = app.primary_monitor().ok().flatten() {
        let scale = monitor.scale_factor();
        let size = monitor.size();
        let pos = monitor.position();
        
        let win_width = 1200.0 * scale;
        let margin = 20.0 * scale;
        
        let x = (pos.x as f64 + (size.width as f64 / scale - 1200.0) / 2.0) as i32;
        let y = (pos.y as f64 + size.height as f64 / scale - 80.0 - margin) as i32;
        
        eprintln!("[Caption2] Positioning at ({}, {})", x, y);
        let _ = win.set_position(LogicalPosition::new(x as f64, y as f64));
    }
    
    // Hydrate with any stored text before showing
    if let Some(state) = app.try_state::<Mutex<Caption2State>>() {
        if let Ok(guard) = state.lock() {
            if !guard.current_text.is_empty() {
                let _ = win.emit("caption2://text", guard.current_text.as_str());
                eprintln!("[Caption2] Hydrated with stored text");
            }
        }
    }
    
    win.show().map_err(|e| e.to_string())?;
    eprintln!("[Caption2] Window shown at bottom-center");
    Ok(())
}

#[tauri::command]
pub fn hide_caption2_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("caption2") {
        win.hide().map_err(|e| e.to_string())?;
        eprintln!("[Caption2] Window hidden");
    }
    Ok(())
}

#[tauri::command]
pub fn set_caption2_text(app: AppHandle, text: String) -> Result<(), String> {
    if let Some(state) = app.try_state::<Mutex<Caption2State>>() {
        if let Ok(mut guard) = state.lock() {
            guard.current_text = text.clone();
        }
    }
    
    if let Some(win) = app.get_webview_window("caption2") {
        use tauri::Emitter;
        let _ = win.emit("caption2://text", text.as_str());
        eprintln!("[Caption2] Text emitted to window: {}", &text[..text.len().min(50)]);
    }
    Ok(())
}
