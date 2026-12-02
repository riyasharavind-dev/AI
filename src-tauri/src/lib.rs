mod captions;
mod caption2;
mod position;

use captions::{
    get_caption_state, handle_captions_moved, hide_captions_overlay, init_captions_window,
    reposition_captions_overlay, set_caption_state, show_captions_overlay, CaptionsPositionGuard,
    CaptionsStateStore,
};
use caption2::{show_caption2_window, hide_caption2_window, set_caption2_text};
use position::{
    apply_preset_position, get_position_state, handle_island_moved, restore_island_position,
    set_custom_position, PositionManager,
};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};

struct BackendProcess(Mutex<Option<Child>>);

fn is_backend_running() -> bool {
    let addr: SocketAddr = "127.0.0.1:4321".parse().expect("valid socket address");
    TcpStream::connect_timeout(&addr, Duration::from_millis(150)).is_ok()
}

fn find_backend_entry(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("backend").join("server.ts"));
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("backend").join("server.ts"));
        }
    }
    if let Ok(res_dir) = app.path().resource_dir() {
        candidates.push(res_dir.join("backend").join("server.ts"));
    }
    candidates.into_iter().find(|p| p.exists())
}

fn ensure_backend_started(app: &AppHandle) -> Option<Child> {
    if is_backend_running() {
        return None;
    }

    let entry = find_backend_entry(app)?;
    let mut cmd = Command::new("node");
    cmd.arg(entry)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn().ok()
}

fn stop_backend(app: &AppHandle) {
    if let Some(state) = app.try_state::<BackendProcess>() {
        if let Ok(mut guard) = state.0.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

pub fn open_settings_window(app: &AppHandle) -> Result<(), String> {
    if let Some(settings_win) = app.get_webview_window("settings") {
        let _ = settings_win.unminimize();
        let _ = settings_win.show();
        let _ = settings_win.set_focus();
        eprintln!("[FRIDAY Settings] Focused existing settings window");
        return Ok(());
    }

    eprintln!("[FRIDAY Settings] Creating settings window");
    WebviewWindowBuilder::new(
        app,
        "settings",
        WebviewUrl::App("index.html?window=settings".into()),
    )
    .title("FRIDAY Settings")
    .inner_size(760.0, 520.0)
    .min_inner_size(640.0, 420.0)
    .resizable(true)
    .decorations(true)
    .center()
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
fn show_island_context_menu(app: AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Island window not found".to_string())?;

    let settings_item = MenuItemBuilder::with_id("settings", "Settings")
        .build(&app)
        .map_err(|e| e.to_string())?;
    let exit_item = MenuItemBuilder::with_id("exit", "Exit")
        .build(&app)
        .map_err(|e| e.to_string())?;

    let menu = MenuBuilder::new(&app)
        .items(&[&settings_item, &exit_item])
        .build()
        .map_err(|e| e.to_string())?;

    eprintln!("[FRIDAY Island] Opening context menu");
    let _ = window.set_focus();
    window.popup_menu(&menu).map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
async fn open_settings(app: AppHandle) -> Result<(), String> {
    open_settings_window(&app)
}

#[tauri::command]
fn exit_application(app: AppHandle) {
    stop_backend(&app);
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let manager = PositionManager::load_or_init(app.handle());
            app.manage(Mutex::new(manager));
            app.manage(Mutex::new(CaptionsPositionGuard::new()));
            app.manage(Mutex::new(CaptionsStateStore::new()));
            app.manage(Mutex::new(caption2::Caption2State::new()));

            let backend_child = ensure_backend_started(app.handle());
            app.manage(BackendProcess(Mutex::new(backend_child)));

            restore_island_position(app.handle());
            init_captions_window(app.handle());
            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "settings" => {
                if let Err(err) = open_settings_window(app) {
                    eprintln!("[FRIDAY Settings] Failed to open settings window: {}", err);
                }
            }
            "exit" => {
                let _ = app.emit("friday://prepare-exit", ());
                let app_handle = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(120));
                    stop_backend(&app_handle);
                    app_handle.exit(0);
                });
            }
            _ => {}
        })
        .on_window_event(|window, event| {
            match (window.label(), event) {
                ("main", WindowEvent::Moved(pos)) => {
                    handle_island_moved(window.app_handle(), pos.x, pos.y);
                }
                ("captions", WindowEvent::Moved(pos)) => {
                    handle_captions_moved(window.app_handle(), pos.x, pos.y);
                }
                ("settings", WindowEvent::Destroyed) => {
                    let _ = window.app_handle().emit("friday://settings-closed", ());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_position_state,
            apply_preset_position,
            set_custom_position,
            show_island_context_menu,
            open_settings,
            exit_application,
            show_captions_overlay,
            reposition_captions_overlay,
            hide_captions_overlay,
            set_caption_state,
            get_caption_state,
            show_caption2_window,
            hide_caption2_window,
            set_caption2_text
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            stop_backend(app_handle);
        }
    });
}
