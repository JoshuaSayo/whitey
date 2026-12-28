#[cfg(target_os = "android")]
pub mod android {
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::{Manager, Runtime};

    pub struct Files<R: Runtime>(pub PluginHandle<R>);

    pub fn init<R: Runtime>() -> TauriPlugin<R> {
        Builder::new("board-files")
            .setup(|app, api| {
                app.manage(Files(api.register_android_plugin(
                    "io.github.joshuasayo.whitey",
                    "BoardFilesPlugin",
                )?));
                Ok(())
            })
            .build()
    }

    pub fn open_web_link(app: &tauri::AppHandle, url: &str) -> Result<(), String> {
        app.state::<Files<tauri::Wry>>()
            .0
            .run_mobile_plugin::<serde_json::Value>(
                "openWebLink",
                serde_json::json!({ "url": url }),
            )
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    #[derive(serde::Deserialize)]
    struct Opened {
        id: i32,
        fd: i32,
    }

    /// Write to the place picked in Android's save screen. The provider learns that the
    /// file is complete, or that it failed, only when `closeWrite` closes its descriptor.
    pub fn write<T>(
        app: &tauri::AppHandle,
        path: &str,
        job: impl FnOnce(std::fs::File) -> Result<T, String>,
    ) -> Result<T, String> {
        use std::os::fd::FromRawFd;
        let files = app.state::<Files<tauri::Wry>>();
        let opened: Opened = files
            .0
            .run_mobile_plugin("openWrite", serde_json::json!({ "path": path }))
            .map_err(|e| e.to_string())?;
        // SAFETY: openWrite detached this duplicate for us, and nothing else holds it.
        let file = unsafe { std::fs::File::from_raw_fd(opened.fd) };
        let done = job(file);
        let closed = files.0.run_mobile_plugin::<serde_json::Value>(
            "closeWrite",
            serde_json::json!({ "id": opened.id, "ok": done.is_ok() }),
        );
        let value = done?;
        closed.map_err(|e| e.to_string())?;
        Ok(value)
    }
}

#[tauri::command]
pub async fn board_files(
    app: tauri::AppHandle,
    paths: Option<Vec<String>>,
    picked: Option<String>,
    display: Option<String>,
) -> Result<serde_json::Value, String> {
    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        let files = app.state::<android::Files<tauri::Wry>>();
        let command = if display.is_some() {
            "displayName"
        } else if paths.is_some() {
            "syncRecent"
        } else {
            "pick"
        };
        files
            .0
            .run_mobile_plugin_async::<serde_json::Value>(
                command,
                serde_json::json!({"paths":paths,"picked":picked,"display":display}),
            )
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, paths, picked, display);
        Err("This picker is only available on Android.".into())
    }
}
