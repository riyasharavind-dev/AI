use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, WebviewWindow};

const DEFAULT_PRESET: &str = "top-center";
const EDGE_MARGIN_LOGICAL: f64 = 12.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionState {
    pub mode: String,
    pub preset: Option<String>,
    pub x: i32,
    pub y: i32,
}

pub struct PositionManager {
    pub state: PositionState,
    storage_path: PathBuf,
    ignore_moved_until: Option<Instant>,
    last_programmatic_pos: Option<(i32, i32)>,
}

impl PositionManager {
    pub fn load_or_init(app: &AppHandle) -> Self {
        let app_dir = app
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| std::env::temp_dir().join("friday-desktop"));
        let _ = fs::create_dir_all(&app_dir);
        let storage_path = app_dir.join("position.json");

        let state = fs::read_to_string(&storage_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<PositionState>(&raw).ok())
            .unwrap_or(PositionState {
                mode: "preset".to_string(),
                preset: Some(DEFAULT_PRESET.to_string()),
                x: 0,
                y: 0,
            });

        Self {
            state,
            storage_path,
            ignore_moved_until: None,
            last_programmatic_pos: None,
        }
    }

    pub fn save(&self) {
        if let Ok(json) = serde_json::to_string_pretty(&self.state) {
            let _ = fs::write(&self.storage_path, json);
        }
    }

    pub fn mark_programmatic_move(&mut self, x: i32, y: i32) {
        self.ignore_moved_until = Some(Instant::now() + Duration::from_millis(200));
        self.last_programmatic_pos = Some((x, y));
    }

    pub fn should_ignore_moved(&mut self, x: i32, y: i32) -> bool {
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

fn window_dimensions(window: &WebviewWindow, scale_factor: f64) -> (i32, i32) {
    match window.outer_size() {
        Ok(size) if size.width > 0 && size.height > 0 => (size.width as i32, size.height as i32),
        _ => (
            (220.0 * scale_factor).round() as i32,
            (64.0 * scale_factor).round() as i32,
        ),
    }
}

fn clamp_to_monitor(x: i32, y: i32, win_w: i32, win_h: i32, monitor: &Monitor) -> (i32, i32) {
    let area = monitor.work_area();
    let min_x = area.position.x;
    let min_y = area.position.y;
    let max_x = (area.position.x + area.size.width as i32 - win_w).max(min_x);
    let max_y = (area.position.y + area.size.height as i32 - win_h).max(min_y);

    (x.clamp(min_x, max_x), y.clamp(min_y, max_y))
}

fn find_target_monitor(
    window: &WebviewWindow,
    x: i32,
    y: i32,
    win_w: i32,
    win_h: i32,
) -> Option<Monitor> {
    let monitors = window.available_monitors().ok()?;
    if monitors.is_empty() {
        return window.primary_monitor().ok().flatten();
    }

    let center_x = x + win_w / 2;
    let center_y = y + win_h / 2;

    for monitor in &monitors {
        let pos = monitor.position();
        let size = monitor.size();
        let in_x = center_x >= pos.x && center_x < pos.x + size.width as i32;
        let in_y = center_y >= pos.y && center_y < pos.y + size.height as i32;
        if in_x && in_y {
            return Some(monitor.clone());
        }
    }

    monitors.into_iter().min_by_key(|monitor| {
        let pos = monitor.position();
        let size = monitor.size();
        let mx = pos.x + (size.width as i32) / 2;
        let my = pos.y + (size.height as i32) / 2;
        let dx = (center_x - mx) as i64;
        let dy = (center_y - my) as i64;
        dx * dx + dy * dy
    })
}

fn compute_preset_coords(preset: &str, window: &WebviewWindow, monitor: &Monitor) -> (i32, i32) {
    let scale = monitor.scale_factor();
    let (win_w, win_h) = window_dimensions(window, scale);
    let area = monitor.work_area();
    let margin = (EDGE_MARGIN_LOGICAL * scale).round() as i32;

    let left = area.position.x + margin;
    let center_x = area.position.x + (area.size.width as i32 - win_w) / 2;
    let right = area.position.x + area.size.width as i32 - win_w - margin;

    let top = area.position.y + margin;
    let bottom = area.position.y + area.size.height as i32 - win_h - margin;

    let (raw_x, raw_y) = match preset {
        "top-left" => (left, top),
        "top-right" => (right, top),
        "bottom-left" => (left, bottom),
        "bottom-center" => (center_x, bottom),
        "bottom-right" => (right, bottom),
        _ => (center_x, top),
    };

    clamp_to_monitor(raw_x, raw_y, win_w, win_h, monitor)
}

pub fn restore_island_position(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let state_mutex = app.state::<Mutex<PositionManager>>();
    let Ok(mut manager) = state_mutex.lock() else {
        let _ = window.show();
        return;
    };

    let (target_x, target_y) = if manager.state.mode == "preset" {
        let preset = manager
            .state
            .preset
            .clone()
            .unwrap_or_else(|| DEFAULT_PRESET.to_string());
        let monitor = window
            .current_monitor()
            .ok()
            .flatten()
            .or_else(|| window.primary_monitor().ok().flatten());

        if let Some(m) = monitor {
            compute_preset_coords(&preset, &window, &m)
        } else {
            (manager.state.x, manager.state.y)
        }
    } else {
        let saved_x = manager.state.x;
        let saved_y = manager.state.y;
        let default_scale = window.scale_factor().unwrap_or(1.0);
        let (win_w, win_h) = window_dimensions(&window, default_scale);
        if let Some(m) = find_target_monitor(&window, saved_x, saved_y, win_w, win_h) {
            let (cw, ch) = window_dimensions(&window, m.scale_factor());
            clamp_to_monitor(saved_x, saved_y, cw, ch, &m)
        } else {
            (saved_x, saved_y)
        }
    };

    manager.mark_programmatic_move(target_x, target_y);
    manager.state.x = target_x;
    manager.state.y = target_y;
    manager.save();

    let _ = window.set_position(PhysicalPosition::new(target_x, target_y));
    let _ = window.show();
}

pub fn handle_island_moved(app: &AppHandle, x: i32, y: i32) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let state_mutex = app.state::<Mutex<PositionManager>>();
    let Ok(mut manager) = state_mutex.lock() else {
        return;
    };

    if manager.should_ignore_moved(x, y) {
        return;
    }

    let default_scale = window.scale_factor().unwrap_or(1.0);
    let (win_w, win_h) = window_dimensions(&window, default_scale);

    let (final_x, final_y) = if let Some(m) = find_target_monitor(&window, x, y, win_w, win_h) {
        let (cw, ch) = window_dimensions(&window, m.scale_factor());
        clamp_to_monitor(x, y, cw, ch, &m)
    } else {
        (x, y)
    };

    if final_x != x || final_y != y {
        manager.mark_programmatic_move(final_x, final_y);
        let _ = window.set_position(PhysicalPosition::new(final_x, final_y));
    }

    if manager.state.mode == "custom"
        && manager.state.x == final_x
        && manager.state.y == final_y
    {
        return;
    }

    manager.state.mode = "custom".to_string();
    manager.state.preset = None;
    manager.state.x = final_x;
    manager.state.y = final_y;
    manager.save();

    let snapshot = manager.state.clone();
    drop(manager);
    let _ = app.emit("island-position-changed", snapshot);
}

#[tauri::command]
pub fn get_position_state(app: AppHandle) -> Result<PositionState, String> {
    let state_mutex = app.state::<Mutex<PositionManager>>();
    let manager = state_mutex
        .lock()
        .map_err(|_| "Failed to lock position state".to_string())?;
    Ok(manager.state.clone())
}

#[tauri::command]
pub fn apply_preset_position(app: AppHandle, preset: String) -> Result<PositionState, String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Island window not found".to_string())?;

    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .or_else(|| window.primary_monitor().ok().flatten())
        .ok_or_else(|| "No monitor detected".to_string())?;

    let (x, y) = compute_preset_coords(&preset, &window, &monitor);

    let state_mutex = app.state::<Mutex<PositionManager>>();
    let snapshot = {
        let mut manager = state_mutex
            .lock()
            .map_err(|_| "Failed to lock position state".to_string())?;
        manager.mark_programmatic_move(x, y);
        manager.state = PositionState {
            mode: "preset".to_string(),
            preset: Some(preset),
            x,
            y,
        };
        manager.save();
        manager.state.clone()
    };

    window
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;

    let _ = app.emit("island-position-changed", snapshot.clone());
    Ok(snapshot)
}

#[tauri::command]
pub fn set_custom_position(app: AppHandle, x: i32, y: i32) -> Result<PositionState, String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Island window not found".to_string())?;

    let default_scale = window.scale_factor().unwrap_or(1.0);
    let (win_w, win_h) = window_dimensions(&window, default_scale);
    let (final_x, final_y) = if let Some(m) = find_target_monitor(&window, x, y, win_w, win_h) {
        let (cw, ch) = window_dimensions(&window, m.scale_factor());
        clamp_to_monitor(x, y, cw, ch, &m)
    } else {
        (x, y)
    };

    let state_mutex = app.state::<Mutex<PositionManager>>();
    let snapshot = {
        let mut manager = state_mutex
            .lock()
            .map_err(|_| "Failed to lock position state".to_string())?;
        manager.mark_programmatic_move(final_x, final_y);
        manager.state = PositionState {
            mode: "custom".to_string(),
            preset: None,
            x: final_x,
            y: final_y,
        };
        manager.save();
        manager.state.clone()
    };

    window
        .set_position(PhysicalPosition::new(final_x, final_y))
        .map_err(|e| e.to_string())?;

    let _ = app.emit("island-position-changed", snapshot.clone());
    Ok(snapshot)
}
