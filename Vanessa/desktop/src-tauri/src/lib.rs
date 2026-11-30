use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "vanessa-companion" {
                    // Preserve the singleton for reopening from the main window.
                    api.prevent_close();
                    let _ = window.hide();
                } else if window.label() == "main" {
                    // Until the tray stage is verified, main Close is an explicit
                    // shell exit, never an inaccessible hidden background app.
                    // The independently launched Python/Ollama services are not owned here.
                    window.app_handle().exit(0);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Vanessa desktop could not start. Check WebView2 and the local backend.");
}
