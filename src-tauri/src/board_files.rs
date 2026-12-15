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
