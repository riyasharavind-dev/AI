use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Monitor, PhysicalPosition, Size, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder,
};

const OVERLAY_HEIGHT_LOGICAL: f64 = 64.0;

pub struct CaptionsPositionGuard {
    ignore_moved_until: Option<Instant>,
    last_programmatic_pos: Option<(i32, i32)>,
}

pub struct CaptionsStateStore {
    latest_json: Option<String>,
}

impl CaptionsStateStore {
    pub fn new() -> Self {
        Self { latest_json: None }
    }
}

impl CaptionsPositionGuard {
    pub fn new() -> Self {
        Self {
            ignore_moved_until: None,
            last_programmatic_pos: None,
        }
    }

    pub fn mark_programmatic(&mut self, x: i32, y: i32) {
        self.ignore_moved_until = Some(Instant::now() + Duration::from_millis(200));
        self.last_programmatic_pos = Some((x, y));
    }

    pub fn should_ignore(&mut self, x: i32, y: i32) -> bool {
        if let Some(until) = self.ignore_moved_until {
            if Instant::now() <= until {
                if let Some((px, py)) = self.last_programmatic_pos {
                    if (x - px).abs() <= 2 && (y - py).abs() <= 2 {
                        return true;
                    }
                }
            } else {
                self.ignore_moved_until = None;
                self.last_programmatic_pos = None;
            }
        }
        false
    }
}

fn find_monitor_for_point(app: &AppHandle, x: i32, y: i32, w: i32, h: i32) -> Option<Monitor> {
    let main_win = app.get_webview_window("main")?;
    let monitors = main_win.available_monitors().ok()?;
    if monitors.is_empty() {
        return main_win.primary_monitor().ok().flatten();
    }

    let cx = x + w / 2;
    let cy = y + h / 2;

    for m in &monitors {
        let pos = m.position();
        let size = m.size();
        if cx >= pos.x
            && cx < pos.x + size.width as i32
            && cy >= pos.y
            && cy < pos.y + size.height as i32
        {
            return Some(m.clone());
        }
    }

    monitors.into_iter().min_by_key(|m| {
        let pos = m.position();
        let size = m.size();
        let mx = pos.x + (size.width as i32) / 2;
        let my = pos.y + (size.height as i32) / 2;
        let dx = (cx - mx) as i64;
        let dy = (cy - my) as i64;
        dx * dx + dy * dy
    })
}

fn active_monitor(app: &AppHandle) -> Option<Monitor> {
    let main_win = app.get_webview_window("main")?;
    main_win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| main_win.primary_monitor().ok().flatten())
}

/// Creates the caption window without making it visible.
/// Used at app startup so the webview is ready to receive state immediately.
fn create_captions_window_inner(app: &AppHandle) -> Result<WebviewWindow, String> {
    // Ensure no stale window exists from a prior run
    if let Some(stale) = app.get_webview_window("captions") {
        let _ = stale.close();
    }

    eprintln!("[FRIDAY-CAPTION-DEBUG] Creating independent caption window (label=captions)");
    let result = WebviewWindowBuilder::new(
        app,
        "captions",
        WebviewUrl::App("index.html?window=captions".into()),
    )
    .title("FRIDAY Captions")
    .inner_size(780.0, OVERLAY_HEIGHT_LOGICAL)
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(true)
    .maximizable(false)
    .minimizable(false)
    .shadow(false)
    .focused(false)
    .visible(false)
    .build()
    .map_err(|e| e.to_string());

    match &result {
        Ok(win) => {
            let _ = win.set_ignore_cursor_events(true);
            eprintln!(
                "[FRIDAY-CAPTION-DEBUG] Caption window created successfully (label={})",
                win.label()
            );
        }
        Err(err) => eprintln!(
            "[FRIDAY-CAPTION-DEBUG] Caption window creation failed: {}",
            err
        ),
    }

    result
}

/// Ensures the caption window exists. Creates it hidden if absent, or returns the existing one.
fn ensure_captions_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(win) = app.get_webview_window("captions") {
        eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] ensure_captions_window: already_exists=true");
        return Ok(win);
    }

    eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] ensure_captions_window: creating_new_window");
    create_captions_window_inner(app)
}

fn position_overlay_window(
    app: &AppHandle,
    win: &WebviewWindow,
    bottom_offset: f64,
    max_width: f64,
) {
    let Some(monitor) = active_monitor(app) else {
        return;
    };

    let scale = monitor.scale_factor();
    let mon_pos = monitor.position();
    let mon_size = monitor.size();

    let desired_logical_w = (max_width + 64.0).max(380.0);
    let max_logical_w = ((mon_size.width as f64) / scale - 32.0).max(320.0);
    let logical_w = desired_logical_w.min(max_logical_w);
    let logical_h = OVERLAY_HEIGHT_LOGICAL;

    let _ = win.set_size(Size::Logical(LogicalSize::new(logical_w, logical_h)));

    let phys_w = (logical_w * scale).round() as i32;
    let phys_h = (logical_h * scale).round() as i32;
    let phys_bottom_offset = (bottom_offset.max(0.0) * scale).round() as i32;

    let centered_x = mon_pos.x + (mon_size.width as i32 - phys_w) / 2;
    let raw_y = mon_pos.y + mon_size.height as i32 - phys_h - phys_bottom_offset;

    let min_x = mon_pos.x;
    let min_y = mon_pos.y;
    let max_x = (mon_pos.x + mon_size.width as i32 - phys_w).max(min_x);
    let max_y = (mon_pos.y + mon_size.height as i32 - phys_h).max(min_y);

    let clamped_x = centered_x.clamp(min_x, max_x);
    let clamped_y = raw_y.clamp(min_y, max_y);

    if let Some(guard) = app.try_state::<Mutex<CaptionsPositionGuard>>() {
        if let Ok(mut g) = guard.lock() {
            g.mark_programmatic(clamped_x, clamped_y);
        }
    }

    let _ = win.set_position(PhysicalPosition::new(clamped_x, clamped_y));
}

/// Shows the caption window with full visibility and restores any pending state.
/// Must only be called when captions should actually appear on screen.
fn show_caption_window_internal(
    app: &AppHandle,
    win: &WebviewWindow,
    bottom_offset: f64,
    max_width: f64,
) -> Result<(), String> {
    position_overlay_window(app, win, bottom_offset, max_width);

    if let Err(err) = win.set_ignore_cursor_events(true) {
        eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] set_ignore_cursor_events failed: {}", err);
    }

    // Hydrate the frontend with whatever state was stored BEFORE showing.
    // Events queued while the window is hidden are delivered once the window becomes visible,
    // guaranteeing correct ordering without any sleep.
    if let Some(state_store) = app.try_state::<Mutex<CaptionsStateStore>>() {
        if let Ok(guard) = state_store.lock() {
            if let Some(ref state_json) = guard.latest_json {
                use tauri::Emitter;
                if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(state_json) {
                    let _ = win.emit("friday://caption-hydrate-state", parsed);
                    eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] caption-hydrate-state delivered");
                } else {
                    eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] caption-hydrate-state: json parse failed");
                }
            } else {
                eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] caption-hydrate-state: no stored state");
            }
        }
    }

    // Now show the window — the frontend has already received its state.
    if let Err(err) = win.show() {
        eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] win.show failed: {}", err);
        return Err(err.to_string());
    }

    eprintln!("[FRIDAY-CAPTION-DEBUG] Caption window shown");
    Ok(())
}

pub fn handle_captions_moved(app: &AppHandle, x: i32, y: i32) {
    if let Some(guard) = app.try_state::<Mutex<CaptionsPositionGuard>>() {
        if let Ok(mut g) = guard.lock() {
            if g.should_ignore(x, y) {
                return;
            }
        }
    }

    #[derive(serde::Serialize, Clone)]
    struct MovedPayload {
        x: i32,
        y: i32,
    }

    let _ = app.emit("friday://captions-moved", MovedPayload { x, y });
}

/// Initializes the caption window infrastructure at app startup.
/// Window is created but kept invisible until captions need to display.
pub fn init_captions_window(app: &AppHandle) {
    if let Err(err) = create_captions_window_inner(app) {
        eprintln!(
            "[FRIDAY-CAPTION-DEBUG] [Rust:captions] init_captions_window failed: {}",
            err
        );
    }
}

#[tauri::command]
pub async fn show_captions_overlay(
    app: AppHandle,
    bottom_offset: f64,
    max_width: f64,
) -> Result<(), String> {
    eprintln!(
        "[FRIDAY-CAPTION-DEBUG] [Rust:captions] show_captions_overlay invoked (bottom_offset={}, max_w={})",
        bottom_offset, max_width
    );
    let win = ensure_captions_window(&app)?;
    show_caption_window_internal(&app, &win, bottom_offset, max_width)
}

#[tauri::command]
pub fn reposition_captions_overlay(
    app: AppHandle,
    bottom_offset: f64,
    max_width: f64,
) -> Result<(), String> {
    eprintln!(
        "[FRIDAY-CAPTION-DEBUG] [Rust:captions] reposition_captions_overlay invoked (bottom_offset={}, max_w={})",
        bottom_offset, max_width
    );
    if let Some(win) = app.get_webview_window("captions") {
        position_overlay_window(&app, &win, bottom_offset, max_width);
    } else {
        eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] reposition_captions_overlay: captions window not found");
    }
    Ok(())
}

#[tauri::command]
pub fn hide_captions_overlay(app: AppHandle) -> Result<(), String> {
    eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] hide_captions_overlay invoked");
    if let Some(win) = app.get_webview_window("captions") {
        if let Err(err) = win.set_ignore_cursor_events(true) {
            eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] set_ignore_cursor_events failed: {}", err);
        }
        if let Err(err) = win.hide() {
            eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] win.hide failed: {}", err);
            return Err(err.to_string());
        }
        eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] hide_captions_overlay success");
    } else {
        eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] hide_captions_overlay: captions window does not exist");
    }
    Ok(())
}

#[tauri::command]
pub fn set_caption_state(app: AppHandle, state_json: String) -> Result<(), String> {
    eprintln!(
        "[FRIDAY-CAPTION-DEBUG] [Rust:captions] set_caption_state invoked (len={})",
        state_json.len()
    );
    let store = app
        .try_state::<Mutex<CaptionsStateStore>>()
        .ok_or_else(|| "CaptionsStateStore not managed".to_string())?;
    let mut guard = store
        .lock()
        .map_err(|_| "Failed to lock CaptionsStateStore".to_string())?;
    guard.latest_json = Some(state_json);
    eprintln!("[FRIDAY-CAPTION-DEBUG] [Rust:captions] set_caption_state stored=true");
    Ok(())
}

#[tauri::command]
pub fn get_caption_state(app: AppHandle) -> Result<Option<String>, String> {
    let store = app
        .try_state::<Mutex<CaptionsStateStore>>()
        .ok_or_else(|| "CaptionsStateStore not managed".to_string())?;
    let guard = store
        .lock()
        .map_err(|_| "Failed to lock CaptionsStateStore".to_string())?;
    eprintln!(
        "[FRIDAY-CAPTION-DEBUG] [Rust:captions] get_caption_state invoked (has_state={})",
        guard.latest_json.is_some()
    );
    Ok(guard.latest_json.clone())
}
