use std::sync::Mutex;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Emitter, Manager, RunEvent, Url,
};

#[cfg(target_os = "macos")]
mod macos_traffic_lights;

/// Paths delivered by Finder "Open With" / double-click before the UI is ready.
struct PendingOpenPaths(Mutex<Vec<String>>);

/// Read a file the user just dropped, opened, or picked in a system dialog.
/// In the App Sandbox this only succeeds for those user-granted paths — the
/// app never enumerates Pictures/Desktop/home.
#[tauri::command]
fn read_file_bytes(path: String) -> Result<Vec<u8>, String> {
    let meta = std::fs::metadata(&path).map_err(|e| format!("Failed to read {path}: {e}"))?;
    if !meta.is_file() {
        return Err(format!("Not a file: {path}"));
    }
    std::fs::read(&path).map_err(|e| format!("Failed to read {path}: {e}"))
}

#[tauri::command]
fn write_file_bytes(path: String, bytes: Vec<u8>) -> Result<(), String> {
    std::fs::write(&path, bytes).map_err(|e| format!("Failed to write {path}: {e}"))
}

/// Drain any paths that launched the app (Open With / double-click).
#[tauri::command]
fn take_pending_open_paths(app: AppHandle) -> Vec<String> {
    app.state::<PendingOpenPaths>()
        .0
        .lock()
        .map(|mut g| std::mem::take(&mut *g))
        .unwrap_or_default()
}

/// Re-apply traffic-light insets (AppKit often resets them after layout).
#[tauri::command]
fn fix_traffic_lights(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let win = app
            .get_webview_window("main")
            .ok_or_else(|| "main window missing".to_string())?;
        let ptr = win.ns_window().map_err(|e| e.to_string())?;
        macos_traffic_lights::apply_traffic_lights(ptr);
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Ok(())
    }
}

#[cfg(target_os = "macos")]
fn apply_traffic_lights_for(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        if let Ok(ptr) = win.ns_window() {
            macos_traffic_lights::apply_traffic_lights(ptr);
        }
    }
}

fn url_to_path(url: &Url) -> Option<String> {
    if url.scheme() == "file" {
        url.to_file_path()
            .ok()
            .map(|p| p.to_string_lossy().into_owned())
    } else {
        let s = url.as_str();
        if s.starts_with('/') {
            Some(s.to_string())
        } else {
            None
        }
    }
}

fn handle_opened_urls(app: &AppHandle, urls: Vec<Url>) {
    let paths: Vec<String> = urls.iter().filter_map(url_to_path).collect();
    if paths.is_empty() {
        return;
    }
    if let Ok(mut guard) = app.state::<PendingOpenPaths>().0.lock() {
        guard.extend(paths.iter().cloned());
    }
    let _ = app.emit("app://open-paths", paths);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PendingOpenPaths(Mutex::new(Vec::new())))
        .invoke_handler(tauri::generate_handler![
            read_file_bytes,
            write_file_bytes,
            take_pending_open_paths,
            fix_traffic_lights
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            let open_item =
                MenuItem::with_id(app, "file_open", "Open…", true, Some("CmdOrCtrl+O"))?;
            let export_item =
                MenuItem::with_id(app, "file_export", "Export…", true, Some("CmdOrCtrl+E"))?;
            let reset_item =
                MenuItem::with_id(app, "file_reset", "Reset Edits", true, None::<&str>)?;

            #[cfg(target_os = "macos")]
            {
                let app_menu = Submenu::with_items(
                    app,
                    "Picto",
                    true,
                    &[
                        &PredefinedMenuItem::about(app, Some("Picto"), None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::services(app, None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::hide(app, None)?,
                        &PredefinedMenuItem::hide_others(app, None)?,
                        &PredefinedMenuItem::show_all(app, None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::quit(app, None)?,
                    ],
                )?;

                let file_menu = Submenu::with_items(
                    app,
                    "File",
                    true,
                    &[
                        &open_item,
                        &export_item,
                        &PredefinedMenuItem::separator(app)?,
                        &reset_item,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::close_window(app, None)?,
                    ],
                )?;

                let edit_menu = Submenu::with_items(
                    app,
                    "Edit",
                    true,
                    &[
                        &PredefinedMenuItem::undo(app, None)?,
                        &PredefinedMenuItem::redo(app, None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::cut(app, None)?,
                        &PredefinedMenuItem::copy(app, None)?,
                        &PredefinedMenuItem::paste(app, None)?,
                        &PredefinedMenuItem::select_all(app, None)?,
                    ],
                )?;

                let window_menu = Submenu::with_items(
                    app,
                    "Window",
                    true,
                    &[
                        &PredefinedMenuItem::minimize(app, None)?,
                        &PredefinedMenuItem::maximize(app, None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::fullscreen(app, None)?,
                    ],
                )?;

                let menu = Menu::with_items(app, &[&app_menu, &file_menu, &edit_menu, &window_menu])?;
                app.set_menu(menu)?;

                // Traffic lights: apply now and again after AppKit layout settles.
                apply_traffic_lights_for(app.handle());
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    for delay_ms in [50_u64, 200, 500, 1200] {
                        std::thread::sleep(std::time::Duration::from_millis(delay_ms));
                        let h = handle.clone();
                        let _ = handle.run_on_main_thread(move || {
                            apply_traffic_lights_for(&h);
                        });
                    }
                });

                if let Some(win) = app.get_webview_window("main") {
                    let handle = app.handle().clone();
                    let _ = win.on_window_event(move |event| {
                        use tauri::WindowEvent;
                        match event {
                            WindowEvent::Resized(_)
                            | WindowEvent::ScaleFactorChanged { .. }
                            | WindowEvent::Focused(true) => {
                                apply_traffic_lights_for(&handle);
                            }
                            _ => {}
                        }
                    });
                }
            }

            #[cfg(not(target_os = "macos"))]
            {
                let file_menu = Submenu::with_items(
                    app,
                    "File",
                    true,
                    &[
                        &open_item,
                        &export_item,
                        &PredefinedMenuItem::separator(app)?,
                        &reset_item,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::quit(app, None)?,
                    ],
                )?;
                let menu = Menu::with_items(app, &[&file_menu])?;
                app.set_menu(menu)?;
            }

            let handle = app.handle().clone();
            app.on_menu_event(move |_app, event| match event.id().as_ref() {
                "file_open" => {
                    let _ = handle.emit("menu://open", ());
                }
                "file_export" => {
                    let _ = handle.emit("menu://export", ());
                }
                "file_reset" => {
                    let _ = handle.emit("menu://reset", ());
                }
                _ => {}
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            if let RunEvent::Opened { urls } = event {
                handle_opened_urls(app, urls);
            }
        });
}
