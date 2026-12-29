//! Whitey desktop shell: window behavior, local storage commands and updates.
//! The whiteboard itself (drawing, document model, UI) lives in the web layer (../src).

mod board_files;
mod ink;
#[cfg(windows)]
mod startup;
mod storage;
mod web;

use std::path::{Path, PathBuf};
use storage::{
    archive, atomic_write, BackupInfo, BoardFileInfo, Storage, WorkspaceFiles, MAIN_BOARD,
};
#[cfg(desktop)]
use tauri::Emitter;
use tauri::{Manager, State};

/// WebKitGTK can deliver a trusted paste with no DataTransfer items for an
/// in-memory PNG. Ask GTK only for that type, never file paths or text.
#[cfg(target_os = "linux")]
#[tauri::command]
async fn read_pasted_png(window: tauri::WebviewWindow) -> Result<tauri::ipc::Response, String> {
    use gtk::gdk;
    if window.label() != "main" || !window.is_focused().unwrap_or(false) {
        return Err("Select the board before pasting.".into());
    }
    let (send, mut receive) = tauri::async_runtime::channel(1);
    window
        .run_on_main_thread(move || {
            let clipboard = gtk::Clipboard::get(&gdk::SELECTION_CLIPBOARD);
            clipboard.request_contents(&gdk::Atom::intern("image/png"), move |_, data| {
                let result = if data.length() <= 0 {
                    Ok(Vec::new())
                } else if data.length() as usize > storage::MAX_ASSET_BYTES {
                    Err("That clipboard image is over 40 MB. Try a smaller picture.".to_owned())
                } else {
                    let bytes = data.data();
                    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
                        Ok(bytes)
                    } else {
                        Err("The clipboard did not contain a readable PNG.".to_owned())
                    }
                };
                let _ = send.try_send(result);
            });
        })
        .map_err(|e| e.to_string())?;
    let bytes = receive.recv().await.ok_or("Clipboard unavailable.")??;
    Ok(tauri::ipc::Response::new(bytes))
}

struct Config {
    settings_path: PathBuf,
}

/// Update and reminder notices need a toast. Their words are fixed here, which keeps
/// free-form messages out of the webview API.
#[cfg(any(windows, target_os = "macos"))]
async fn show_notice(
    app: tauri::AppHandle,
    title: String,
    body: &'static str,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut notice = notify_rust::Notification::new();
        notice.summary(&title).body(body).auto_icon();
        #[cfg(windows)]
        if !tauri::is_dev() {
            notice.app_id(&app.config().identifier);
        }
        #[cfg(target_os = "macos")]
        let _ = notify_rust::set_application(if tauri::is_dev() {
            "com.apple.Terminal"
        } else {
            &app.config().identifier
        });
        notice.show().map(|_| ()).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(any(windows, target_os = "macos"))]
#[tauri::command]
async fn notify_update(app: tauri::AppHandle, version: semver::Version) -> Result<(), String> {
    show_notice(
        app,
        format!("Whitey {version} is ready"),
        "Open Whitey to see what's new. Update now or later, it's up to you.",
    )
    .await
}

#[cfg(any(windows, target_os = "macos"))]
#[tauri::command]
async fn notify_reminder(app: tauri::AppHandle) -> Result<(), String> {
    show_notice(
        app,
        "A reminder from your board".into(),
        "Open Whitey to see it.",
    )
    .await
}

/// How Windows writes dates, such as "dd/MM/yyyy". Its web view goes by the language alone.
#[tauri::command]
fn short_date() -> Option<String> {
    #[cfg(windows)]
    return windows_registry::CURRENT_USER
        .open(r"Control Panel\International")
        .and_then(|key| key.get_string("sShortDate"))
        .ok();
    #[cfg(not(windows))]
    None
}

#[tauri::command]
fn data_location(store: State<Storage>) -> String {
    store.root().display().to_string()
}

/// Which board a command is for: the one named, or "main" (tab 1, `workspace.whitey`)
/// when an older caller leaves it out.
fn board_or_main(board: &Option<String>) -> &str {
    board.as_deref().unwrap_or(MAIN_BOARD)
}

#[tauri::command]
fn load_workspace(store: State<Storage>, board: Option<String>) -> Result<WorkspaceFiles, String> {
    store.load(board_or_main(&board))
}

#[tauri::command]
fn save_workspace(
    store: State<Storage>,
    json: String,
    board: Option<String>,
) -> Result<(), String> {
    store.save(board_or_main(&board), &json)
}

#[tauri::command]
fn quarantine_workspace(
    store: State<Storage>,
    board: Option<String>,
) -> Result<Option<String>, String> {
    store.quarantine(board_or_main(&board))
}

#[tauri::command]
fn snapshot_backup(
    store: State<Storage>,
    json: String,
    reason: String,
    board: Option<String>,
) -> Result<(), String> {
    store
        .snapshot(&json, &reason, board_or_main(&board))
        .map(|_| ())
}

#[tauri::command]
fn list_boards(store: State<Storage>) -> Result<Vec<BoardFileInfo>, String> {
    store.list_boards()
}

#[tauri::command]
async fn load_replay(store: State<'_, Storage>, board: String) -> Result<Option<String>, String> {
    store.load_replay(&board)
}

#[tauri::command]
async fn save_replay(
    store: State<'_, Storage>,
    board: String,
    json: Option<String>,
) -> Result<(), String> {
    store.save_replay(&board, json.as_deref())
}

#[tauri::command]
fn load_tabs(store: State<Storage>) -> Result<Option<String>, String> {
    store.load_tabs()
}

#[tauri::command]
fn save_tabs(store: State<Storage>, json: String) -> Result<(), String> {
    store.save_tabs(&json)
}

#[tauri::command]
fn list_backups(store: State<Storage>) -> Result<Vec<BackupInfo>, String> {
    store.list()
}

#[tauri::command]
fn read_backup(store: State<Storage>, name: String) -> Result<String, String> {
    store.read_backup(&name)
}

/// The raw bytes of a binary upload. If WebView2 blocks the custom IPC protocol,
/// Tauri falls back to postMessage, which sends them as a JSON array of numbers.
fn body_bytes<'a>(
    request: &'a tauri::ipc::Request<'_>,
    what: &str,
) -> Result<std::borrow::Cow<'a, [u8]>, String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => Ok(std::borrow::Cow::Borrowed(bytes)),
        tauri::ipc::InvokeBody::Json(serde_json::Value::Array(values)) => values
            .iter()
            .map(|v| v.as_u64().and_then(|n| u8::try_from(n).ok()))
            .collect::<Option<Vec<u8>>>()
            .map(std::borrow::Cow::Owned)
            .ok_or_else(|| format!("expected {what} bytes")),
        _ => Err(format!("expected {what} bytes")),
    }
}

/// The value of a request header, or an error naming it.
fn header<'a>(request: &'a tauri::ipc::Request<'_>, name: &str) -> Result<&'a str, String> {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| format!("missing {name}"))
}

/// Store a pasted picture. The body is the raw file bytes (no JSON or base64
/// overhead); the `x-asset-name` header carries its content-hash name.
#[tauri::command]
async fn save_asset(
    store: State<'_, Storage>,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let name = header(&request, "x-asset-name")?;
    store.save_asset(name, &body_bytes(&request, "picture")?)
}

/// Read a stored picture as raw bytes.
#[tauri::command]
async fn read_asset(
    store: State<'_, Storage>,
    name: String,
) -> Result<tauri::ipc::Response, String> {
    store.read_asset(&name).map(tauri::ipc::Response::new)
}

/// Store a font file she added, the same way as a picture (`x-font-name` header).
#[tauri::command]
async fn save_font(
    store: State<'_, Storage>,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let name = header(&request, "x-font-name")?;
    store.save_font(name, &body_bytes(&request, "font")?)
}

/// Read a stored font file as raw bytes.
#[tauri::command]
async fn read_font(
    store: State<'_, Storage>,
    name: String,
) -> Result<tauri::ipc::Response, String> {
    store.read_font(&name).map(tauri::ipc::Response::new)
}

/// Read a board file the user picked in the Open dialog.
#[tauri::command]
fn read_board_file(path: String) -> Result<String, String> {
    use std::io::ErrorKind;
    let plain = |e: std::io::Error| match e.kind() {
        ErrorKind::NotFound => "the file isn't there anymore".into(),
        ErrorKind::InvalidData => "this is not a Whitey board, or the file is damaged".into(),
        _ => e.to_string(),
    };
    let meta = std::fs::metadata(&path).map_err(plain)?;
    if meta.len() > 512 * 1024 * 1024 {
        return Err("file is too large to be a Whitey board".into());
    }
    std::fs::read_to_string(&path).map_err(plain)
}

/// Files that Whitey was started with (a double-click on a board), until the web layer takes them.
#[cfg(desktop)]
#[derive(Default)]
struct FilesToOpen(std::sync::Mutex<Vec<PathBuf>>);

#[cfg(desktop)]
#[derive(serde::Serialize)]
struct FileToOpen {
    path: String,
    /// Set when this is the live file of one of Whitey's own boards.
    board: Option<String>,
}

#[cfg(desktop)]
fn files_in(args: impl IntoIterator<Item = String>, cwd: &Path) -> Vec<PathBuf> {
    args.into_iter()
        .skip(1)
        .map(|arg| cwd.join(arg))
        // A board that was just moved or deleted still gets a message.
        .filter(|path| {
            path.is_file()
                || path
                    .extension()
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("whitey"))
        })
        .collect()
}

#[cfg(desktop)]
#[tauri::command]
fn take_files_to_open(
    store: State<Storage>,
    waiting: State<FilesToOpen>,
) -> Result<Vec<FileToOpen>, String> {
    let paths = std::mem::take(&mut *waiting.0.lock().map_err(|e| e.to_string())?);
    Ok(paths
        .into_iter()
        .map(|path| FileToOpen {
            board: store.board_at(&path),
            path: path.display().to_string(),
        })
        .collect())
}

/// Write a finished file to the location the user picked in the Save dialog.
async fn write_picked(app: tauri::AppHandle, path: String, bytes: Vec<u8>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "android")]
        {
            board_files::android::write(&app, &path, |mut file| {
                std::io::Write::write_all(&mut file, &bytes).map_err(|e| e.to_string())
            })
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = app;
            atomic_write(&PathBuf::from(path), &bytes)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Write a board file to the location the user picked in the Save dialog.
#[tauri::command]
async fn write_board_file(app: tauri::AppHandle, path: String, json: String) -> Result<(), String> {
    write_picked(app, path, json.into_bytes()).await
}

/// Write an exported picture, video or PDF where the user picked in the Save dialog. The
/// body is the raw file bytes; the `x-path` header carries the path, percent-encoded
/// so any file name (spaces, accents, emoji) survives the trip.
#[tauri::command]
async fn write_export_file(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let path = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .and_then(storage::percent_decode)
        .ok_or("missing file path")?;
    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.clone(),
        tauri::ipc::InvokeBody::Json(serde_json::Value::Array(values)) => values
            .iter()
            .map(|v| v.as_u64().and_then(|n| u8::try_from(n).ok()))
            .collect::<Option<Vec<u8>>>()
            .ok_or("expected file bytes")?,
        _ => return Err("expected file bytes".into()),
    };
    write_picked(app, path, bytes).await
}

/// The backup picked for restoring, kept open while she chooses boards from it.
#[derive(Default)]
struct PickedArchive(std::sync::Mutex<Option<archive::OpenArchive>>);

#[derive(serde::Serialize)]
struct ArchiveWritten {
    #[serde(flatten)]
    packed: archive::Packed,
    /// Read back from start to end. False where the destination only allows writing.
    checked: bool,
}

/// Android documents are content:// addresses, which only the fs plugin can open.
#[cfg(target_os = "android")]
fn open_document(app: &tauri::AppHandle, path: &str) -> Result<std::fs::File, String> {
    use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};
    let mut options = OpenOptions::new();
    options.read(true);
    let path: FilePath = path.parse().map_err(|_| "unreadable file address")?;
    app.fs().open(path, options).map_err(|e| e.to_string())
}

/// Pack every listed board with its pictures and fonts into one file.
#[tauri::command]
async fn write_archive(
    app: tauri::AppHandle,
    path: String,
    manifest: String,
    boards: Vec<archive::ArchiveBoard>,
    extras: String,
) -> Result<ArchiveWritten, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = app.state::<Storage>();
        #[cfg(target_os = "android")]
        {
            use std::io::Seek;
            let (packed, entries) = board_files::android::write(&app, &path, |file| {
                let copy = file.try_clone().map_err(|e| e.to_string())?;
                let out = zip::ZipWriter::new_stream(std::io::BufWriter::new(copy));
                let written = store.pack(out, &manifest, &boards, &extras)?;
                // A pipe has nothing to sync.
                let _ = file.sync_all();
                Ok(written)
            })?;
            // Some places accept a new file but can't show it again. A readable copy
            // that turns out wrong is an error, once a cloud folder has had time to store it.
            let mut tries = 0;
            let checked = loop {
                let file = match open_document(&app, &path) {
                    Ok(f) if (&f).seek(std::io::SeekFrom::End(0)).is_ok() => f,
                    _ => break false,
                };
                (&file).rewind().map_err(|e| e.to_string())?;
                match archive::verify(file, entries) {
                    Ok(()) => break true,
                    Err(e) if tries == 10 => return Err(e),
                    Err(_) => tries += 1,
                }
                std::thread::sleep(std::time::Duration::from_millis(500));
            };
            Ok(ArchiveWritten { packed, checked })
        }
        #[cfg(not(target_os = "android"))]
        {
            // Checked before it takes the place of an older backup with the same name.
            let packed = storage::atomic_write_with(&PathBuf::from(path), |tmp| {
                use std::io::Seek;
                let copy = tmp.try_clone().map_err(|e| e.to_string())?;
                let out = zip::ZipWriter::new(std::io::BufWriter::new(copy));
                let (packed, entries) = store.pack(out, &manifest, &boards, &extras)?;
                tmp.rewind().map_err(|e| e.to_string())?;
                archive::verify(tmp.try_clone().map_err(|e| e.to_string())?, entries)?;
                Ok(packed)
            })?;
            Ok(ArchiveWritten {
                packed,
                checked: true,
            })
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Open a backup she picked and list what is in it. Nothing is restored yet.
#[tauri::command]
async fn open_archive(app: tauri::AppHandle, path: String) -> Result<archive::ArchiveInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "android")]
        let file = open_document(&app, &path)?;
        #[cfg(not(target_os = "android"))]
        let file = std::fs::File::open(&path).map_err(|e| e.to_string())?;
        let mut opened = app.state::<Storage>().open_archive(file)?;
        let info = archive::list(&mut opened)?;
        *app.state::<PickedArchive>()
            .0
            .lock()
            .map_err(|e| e.to_string())? = Some(opened);
        Ok(info)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Run `job` on the open backup, away from the window's thread.
async fn with_archive<T: Send + 'static>(
    app: tauri::AppHandle,
    job: impl FnOnce(&Storage, &mut archive::OpenArchive) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app.state::<PickedArchive>();
        let mut open = picked.0.lock().map_err(|e| e.to_string())?;
        let open = open.as_mut().ok_or("Choose the backup file again.")?;
        job(&app.state::<Storage>(), open)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn read_archive_board(app: tauri::AppHandle, id: String) -> Result<String, String> {
    with_archive(app, move |_, open| archive::read_board(open, &id)).await
}

/// My Stuff, scripts and preferences, or nothing in a backup from before v0.2.7.
#[tauri::command]
async fn read_archive_extras(app: tauri::AppHandle) -> Result<Option<String>, String> {
    with_archive(app, move |_, open| archive::read_extras(open)).await
}

/// Store pictures and fonts from the open backup. Returns the names of damaged ones.
#[tauri::command]
async fn unpack_archive_files(
    app: tauri::AppHandle,
    names: Vec<String>,
) -> Result<Vec<String>, String> {
    with_archive(app, move |store, open| store.unpack_files(open, &names)).await
}

#[tauri::command]
fn close_archive(picked: State<PickedArchive>) {
    if let Ok(mut open) = picked.0.lock() {
        *open = None;
    }
}

#[tauri::command]
async fn review_files(
    app: tauri::AppHandle,
    protected: Vec<String>,
    reviewed: Option<Vec<storage::Candidate>>,
) -> Result<Vec<storage::Candidate>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Storage>().review_files(
            &app.state::<Config>().settings_path,
            protected,
            reviewed,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn load_settings(cfg: State<Config>) -> Result<Option<String>, String> {
    match std::fs::read_to_string(&cfg.settings_path) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{e}")),
    }
}

#[tauri::command]
fn save_settings(cfg: State<Config>, json: String) -> Result<(), String> {
    atomic_write(&cfg.settings_path, json.as_bytes())
}

/// The window only ever shows Whitey itself. Links open in the browser (web.rs).
fn own_page(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        // Windows and Android serve the app from this address.
        "http" | "https" => url.host_str() == Some("tauri.localhost") && url.port().is_none(),
        _ => url.as_str() == "about:blank",
    }
}

/// Open the window with its theme and background already set. Setting them on an open window is
/// too late: on Windows it stays white until the page first paints.
fn open_window(app: &tauri::App, settings_path: &Path) -> tauri::Result<()> {
    let config = &app.config().app.windows[0];
    let builder = tauri::WebviewWindowBuilder::from_config(app.handle(), config)?
        .on_navigation(|url| tauri::is_dev() || own_page(url));
    #[cfg(mobile)]
    {
        let _ = settings_path;
        builder.build()?;
    }
    #[cfg(desktop)]
    {
        use tauri::{window::Color, Theme};
        // --paper in dark mode (src/ui/styles.css).
        const DARK: Color = Color(0x1b, 0x19, 0x20, 0xff);
        let settings = std::fs::read_to_string(settings_path).unwrap_or_default();
        let theme = start_theme(&settings);
        let mut builder = builder.theme(theme);
        if theme == Some(Theme::Dark) || (theme.is_none() && device_dark()) {
            builder = builder.background_color(DARK);
        }
        let window = builder.build()?;
        // Linux only tells the device's theme once there is a window.
        if theme.is_none() && window.theme().ok() == Some(Theme::Dark) {
            let _ = window.set_background_color(Some(DARK));
        }
    }
    Ok(())
}

/// The theme in the settings file; `None` follows the device.
#[cfg(desktop)]
fn start_theme(settings: &str) -> Option<tauri::Theme> {
    let settings: serde_json::Value = serde_json::from_str(settings).unwrap_or_default();
    match settings["theme"].as_str() {
        Some("dark") => Some(tauri::Theme::Dark),
        Some("device") => None,
        _ => Some(tauri::Theme::Light),
    }
}

#[cfg(windows)]
fn device_dark() -> bool {
    windows_registry::CURRENT_USER
        .open(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|key| key.get_u32("AppsUseLightTheme"))
        .is_ok_and(|light| light == 0)
}

#[cfg(all(desktop, not(windows)))]
fn device_dark() -> bool {
    false
}

/// Keep native Documents boards where they are. Android and the Linux Flatpak
/// use private data and expose copies through the system file picker.
fn data_dir(app: &tauri::App) -> PathBuf {
    if let Ok(dir) = std::env::var("WHITEY_DATA_DIR") {
        if !dir.is_empty() {
            return PathBuf::from(dir);
        }
    }
    #[cfg(any(mobile, target_os = "linux"))]
    if cfg!(mobile) || Path::new("/.flatpak-info").exists() {
        if let Ok(dir) = app.path().app_data_dir() {
            return dir.join("boards");
        }
    }
    // "Whitey Test" (tauri.test.conf.json) must never open the real boards.
    let folder = if app.config().identifier.ends_with(".test") {
        "Whitey Test"
    } else {
        "Whitey"
    };
    app.path()
        .document_dir()
        .map(|d| d.join(folder))
        .or_else(|_| app.path().app_data_dir().map(|d| d.join("boards")))
        .unwrap_or_else(|_| PathBuf::from("Whitey"))
}

#[cfg(desktop)]
#[tauri::command]
fn set_autostart(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        startup::set(&app.package_info().name, on)
    }
    #[cfg(not(windows))]
    {
        use tauri_plugin_autostart::ManagerExt;
        let launch = app.autolaunch();
        let result = if on {
            launch.enable()
        } else {
            launch.disable()
        };
        result.map_err(|e| e.to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(windows)]
    if ink::is_reader() {
        return;
    }
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        // A second launch focuses the existing window instead of opening another
        // copy that could overwrite the same board.
        let args = std::env::args_os().filter_map(|arg| arg.into_string().ok());
        let cwd = std::env::current_dir().unwrap_or_default();
        builder = builder.manage(FilesToOpen(files_in(args, &cwd).into()));
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            let files = files_in(args, Path::new(&cwd));
            if !files.is_empty() {
                if let Ok(mut waiting) = app.state::<FilesToOpen>().0.lock() {
                    waiting.extend(files);
                }
                let _ = app.emit("files-to-open", ());
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }));
        builder = builder
            .plugin(tauri_plugin_updater::Builder::new().build())
            // Remembers window size, position and maximized state between sessions.
            .plugin(tauri_plugin_window_state::Builder::default().build())
            // Query the OS through the plugin. Only the desktop command may change startup.
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                None,
            ));
    }
    // On Android there is one full-screen window, no pinning and no self-updater:
    // new versions are installed from the APK (see docs/ANDROID.md).

    #[cfg(mobile)]
    {
        builder = builder.plugin(tauri_plugin_fs::init());
    }
    // Find in handwriting on Android: ML Kit through the Kotlin InkPlugin.
    #[cfg(target_os = "android")]
    {
        builder = builder
            .plugin(ink::init())
            .plugin(board_files::android::init());
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let root = data_dir(app);
            app.manage(Storage::new(root));
            let settings_path = app
                .path()
                .app_config_dir()
                .map(|d| d.join("settings.json"))
                .unwrap_or_else(|_| PathBuf::from("settings.json"));
            app.manage(Config {
                settings_path: settings_path.clone(),
            });
            app.manage(PickedArchive::default());
            open_window(app, &settings_path)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            board_files::board_files,
            #[cfg(any(windows, target_os = "macos"))]
            notify_update,
            #[cfg(any(windows, target_os = "macos"))]
            notify_reminder,
            #[cfg(desktop)]
            set_autostart,
            #[cfg(desktop)]
            take_files_to_open,
            #[cfg(target_os = "linux")]
            read_pasted_png,
            data_location,
            short_date,
            review_files,
            load_workspace,
            save_workspace,
            quarantine_workspace,
            snapshot_backup,
            list_boards,
            load_replay,
            save_replay,
            load_tabs,
            save_tabs,
            list_backups,
            read_backup,
            save_asset,
            read_asset,
            save_font,
            read_font,
            read_board_file,
            write_board_file,
            write_export_file,
            write_archive,
            open_archive,
            read_archive_board,
            read_archive_extras,
            unpack_archive_files,
            close_archive,
            load_settings,
            save_settings,
            ink::ink_status,
            ink::ink_download,
            ink::ink_recognize,
            web::fetch_page,
            web::fetch_picture,
            web::open_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Whitey");
}

#[cfg(all(test, desktop))]
mod tests {
    #[test]
    fn the_window_starts_in_the_saved_theme() {
        use super::start_theme;
        use tauri::Theme;
        assert_eq!(start_theme(r#"{"theme":"dark"}"#), Some(Theme::Dark));
        assert_eq!(start_theme(r#"{"theme":"device"}"#), None);
        for light in [r#"{"theme":"light"}"#, "{}", "", "not json"] {
            assert_eq!(start_theme(light), Some(Theme::Light));
        }
    }

    #[test]
    fn the_window_stays_on_its_own_page() {
        let own = |url: &str| super::own_page(&url.parse().unwrap());
        for url in ["tauri://localhost/", "http://tauri.localhost/index.html"] {
            assert!(own(url), "{url}");
        }
        for url in [
            "https://example.com/",
            "http://tauri.localhost.example.com/",
            "http://tauri.localhost:8080/",
            "http://ipc.localhost/",
            "file:///C:/page.html",
            "data:text/html,hi",
        ] {
            assert!(!own(url), "{url}");
        }
    }

    #[test]
    fn files_and_missing_boards_in_the_arguments_are_opened() {
        let dir = tempfile::tempdir().unwrap();
        let board = dir.path().join("My plan.whitey");
        std::fs::write(&board, "{}").unwrap();
        let args = [
            "whitey.exe",
            "--flag",
            "gone.txt",
            "gone.WHITEY",
            "My plan.whitey",
        ];
        let gone = dir.path().join("gone.WHITEY");
        assert_eq!(
            super::files_in(args.map(String::from), dir.path()),
            [gone.as_path(), board.as_path()]
        );
        let error = super::read_board_file(gone.display().to_string()).unwrap_err();
        assert_eq!(error, "the file isn't there anymore");
        std::fs::write(&gone, [0xff, 0xfe, 0x00]).unwrap();
        let error = super::read_board_file(gone.display().to_string()).unwrap_err();
        assert!(error.starts_with("this is not a Whitey board"));
        // The first argument is the program itself.
        assert!(super::files_in([board.display().to_string()], dir.path()).is_empty());
    }
}
