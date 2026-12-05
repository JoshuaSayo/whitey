//! Local, file-based storage for the whiteboard.
//!
//! Layout (under `Documents\Whitey` on Windows, separate from the install folder):
//!   workspace.whitey           the board, replaced atomically on every save
//!   workspace.previous.whitey  a recent known-good save (refreshed at most once a minute)
//!   backups\*.whitey           timestamped snapshots (newest `MAX_BACKUPS` kept)
//!   workspace.corrupt-*.whitey an unreadable board moved aside, never deleted
//!   assets\<hash>.<ext>        pasted pictures, named by a hash of their bytes and never
//!                              deleted (undo, backups and copies of the board refer to them)

use serde::Serialize;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const MAIN_FILE: &str = "workspace.whitey";
pub const PREVIOUS_FILE: &str = "workspace.previous.whitey";
pub const BACKUP_DIR: &str = "backups";
pub const MAX_BACKUPS: usize = 60;
pub const ASSET_DIR: &str = "assets";
/// Same limit as MAX_ASSET_BYTES in src/model/assets.ts.
pub const MAX_ASSET_BYTES: usize = 40 * 1024 * 1024;
const PREVIOUS_REFRESH: Duration = Duration::from_secs(60);

#[derive(Debug, Serialize, PartialEq)]
pub struct WorkspaceFiles {
    pub main: Option<String>,
    pub previous: Option<String>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct BackupInfo {
    pub name: String,
    pub modified: u64,
    pub size: u64,
}

pub struct Storage {
    root: PathBuf,
    last_previous: Mutex<Option<SystemTime>>,
    /// Serializes writes so two saves can never interleave.
    write_lock: Mutex<()>,
    /// Serializes picture writes separately, so a big picture never delays a board save.
    asset_lock: Mutex<()>,
}

pub type Result<T> = std::result::Result<T, String>;

fn err<E: std::fmt::Display>(context: &str) -> impl FnOnce(E) -> String + '_ {
    move |e| format!("{context}: {e}")
}

/// Decode a percent-encoded UTF-8 string (JavaScript's `encodeURIComponent`).
/// Returns None for a broken escape or bytes that are not UTF-8.
pub fn percent_decode(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = s.get(i + 1..i + 3)?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Write `data` to `path` atomically: write a temp file in the same folder,
/// flush it to disk, then rename it over the destination.
pub fn atomic_write(path: &Path, data: &[u8]) -> Result<()> {
    let dir = path.parent().ok_or("path has no parent folder")?;
    fs::create_dir_all(dir).map_err(err("create folder"))?;
    let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("file");
    let tmp = dir.join(format!(".{file_name}.tmp"));
    {
        let mut f = File::create(&tmp).map_err(err("create temp file"))?;
        f.write_all(data).map_err(err("write temp file"))?;
        f.sync_all().map_err(err("flush temp file"))?;
    }
    // On Windows, std::fs::rename replaces an existing file (MOVEFILE_REPLACE_EXISTING).
    fs::rename(&tmp, path).map_err(err("replace file"))?;
    Ok(())
}

fn read_opt(path: &Path) -> Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("read {}: {e}", path.display())),
    }
}

fn sanitize_reason(reason: &str) -> String {
    let s: String = reason
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .take(40)
        .collect();
    if s.is_empty() {
        "backup".into()
    } else {
        s
    }
}

/// Backup names are plain file names produced by `snapshot`; reject anything else.
fn valid_backup_name(name: &str) -> bool {
    name.ends_with(".whitey")
        && !name.contains(['/', '\\', ':'])
        && !name.starts_with('.')
        && name.len() < 120
}

/// Picture names are a lowercase hex hash plus an image extension, nothing else, so
/// they can never point outside the assets folder. Same rule as ASSET_NAME_RE in
/// src/model/assets.ts.
pub fn valid_asset_name(name: &str) -> bool {
    let Some((stem, ext)) = name.split_once('.') else {
        return false;
    };
    (16..=64).contains(&stem.len())
        && stem
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        && matches!(ext, "png" | "jpg" | "gif" | "webp")
}

impl Storage {
    pub fn new(root: PathBuf) -> Self {
        Storage {
            root,
            last_previous: Mutex::new(None),
            write_lock: Mutex::new(()),
            asset_lock: Mutex::new(()),
        }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn main_path(&self) -> PathBuf {
        self.root.join(MAIN_FILE)
    }
    fn previous_path(&self) -> PathBuf {
        self.root.join(PREVIOUS_FILE)
    }
    fn backup_dir(&self) -> PathBuf {
        self.root.join(BACKUP_DIR)
    }
    fn asset_path(&self, name: &str) -> Result<PathBuf> {
        if !valid_asset_name(name) {
            return Err("invalid picture name".into());
        }
        Ok(self.root.join(ASSET_DIR).join(name))
    }

    /// Store a picture. Names are content hashes, so when the file already exists
    /// it holds these bytes and nothing is written.
    pub fn save_asset(&self, name: &str, data: &[u8]) -> Result<()> {
        let path = self.asset_path(name)?;
        if data.is_empty() || data.len() > MAX_ASSET_BYTES {
            return Err("picture is empty or too large".into());
        }
        let _guard = self
            .asset_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        if path.is_file() {
            return Ok(());
        }
        atomic_write(&path, data)
    }

    pub fn read_asset(&self, name: &str) -> Result<Vec<u8>> {
        let path = self.asset_path(name)?;
        fs::read(path).map_err(err("read picture"))
    }

    pub fn load(&self) -> Result<WorkspaceFiles> {
        fs::create_dir_all(&self.root).map_err(err("create data folder"))?;
        Ok(WorkspaceFiles {
            main: read_opt(&self.main_path())?,
            previous: read_opt(&self.previous_path())?,
        })
    }

    pub fn save(&self, json: &str) -> Result<()> {
        let _guard = self
            .write_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        let main = self.main_path();
        // Refresh the "previous" copy from the current main file before replacing it.
        if main.exists() {
            let mut last = self
                .last_previous
                .lock()
                .map_err(|_| "storage lock poisoned")?;
            let due = last.map_or(true, |t| {
                t.elapsed().unwrap_or(PREVIOUS_REFRESH) >= PREVIOUS_REFRESH
            });
            if due {
                let current = fs::read(&main).map_err(err("read current board"))?;
                atomic_write(&self.previous_path(), &current)?;
                *last = Some(SystemTime::now());
            }
        }
        atomic_write(&main, json.as_bytes())
    }

    /// Move the main file aside so a damaged board is preserved for recovery.
    pub fn quarantine(&self) -> Result<Option<String>> {
        let _guard = self
            .write_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        let main = self.main_path();
        if !main.exists() {
            return Ok(None);
        }
        let name = format!(
            "workspace.corrupt-{}.whitey",
            chrono::Local::now().format("%Y%m%d-%H%M%S")
        );
        fs::rename(&main, self.root.join(&name)).map_err(err("move damaged board"))?;
        Ok(Some(name))
    }

    pub fn snapshot(&self, json: &str, reason: &str) -> Result<String> {
        let dir = self.backup_dir();
        fs::create_dir_all(&dir).map_err(err("create backups folder"))?;
        let name = format!(
            "{}-{}.whitey",
            chrono::Local::now().format("%Y%m%d-%H%M%S-%3f"),
            sanitize_reason(reason)
        );
        atomic_write(&dir.join(&name), json.as_bytes())?;
        self.prune(MAX_BACKUPS)?;
        Ok(name)
    }

    fn prune(&self, keep: usize) -> Result<()> {
        let mut names: Vec<String> = self.list()?.into_iter().map(|b| b.name).collect();
        // Names start with a sortable timestamp; list() returns newest first.
        if names.len() <= keep {
            return Ok(());
        }
        for old in names.split_off(keep) {
            let _ = fs::remove_file(self.backup_dir().join(old));
        }
        Ok(())
    }

    pub fn list(&self) -> Result<Vec<BackupInfo>> {
        let dir = self.backup_dir();
        let entries = match fs::read_dir(&dir) {
            Ok(e) => e,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
            Err(e) => return Err(format!("list backups: {e}")),
        };
        let mut out: Vec<BackupInfo> = entries
            .filter_map(|e| e.ok())
            .filter_map(|e| {
                let name = e.file_name().to_str()?.to_string();
                if !valid_backup_name(&name) {
                    return None;
                }
                let meta = e.metadata().ok()?;
                let modified = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                Some(BackupInfo {
                    name,
                    modified,
                    size: meta.len(),
                })
            })
            .collect();
        out.sort_by(|a, b| b.name.cmp(&a.name));
        Ok(out)
    }

    pub fn read_backup(&self, name: &str) -> Result<String> {
        if !valid_backup_name(name) {
            return Err("invalid backup name".into());
        }
        fs::read_to_string(self.backup_dir().join(name)).map_err(err("read backup"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> (tempfile::TempDir, Storage) {
        let dir = tempfile::tempdir().unwrap();
        let s = Storage::new(dir.path().join("Whitey"));
        (dir, s)
    }

    #[test]
    fn first_run_has_no_files() {
        let (_d, s) = store();
        assert_eq!(
            s.load().unwrap(),
            WorkspaceFiles {
                main: None,
                previous: None
            }
        );
        assert!(s.root().exists());
    }

    #[test]
    fn save_then_load_round_trips_and_keeps_previous() {
        let (_d, s) = store();
        s.save("v1").unwrap();
        assert_eq!(s.load().unwrap().main.as_deref(), Some("v1"));
        assert_eq!(s.load().unwrap().previous, None);
        s.save("v2").unwrap();
        let f = s.load().unwrap();
        assert_eq!(f.main.as_deref(), Some("v2"));
        assert_eq!(f.previous.as_deref(), Some("v1"));
        // previous is refreshed at most once a minute
        s.save("v3").unwrap();
        assert_eq!(s.load().unwrap().previous.as_deref(), Some("v1"));
        // no temp files are left behind
        let leftovers: Vec<_> = fs::read_dir(s.root())
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty());
    }

    #[test]
    fn quarantine_moves_main_aside() {
        let (_d, s) = store();
        assert_eq!(s.quarantine().unwrap(), None);
        s.save("garbage").unwrap();
        let name = s.quarantine().unwrap().unwrap();
        assert!(name.starts_with("workspace.corrupt-"));
        assert_eq!(s.load().unwrap().main, None);
        assert_eq!(fs::read_to_string(s.root().join(name)).unwrap(), "garbage");
    }

    #[test]
    fn percent_decoding_matches_encode_uri_component() {
        assert_eq!(
            percent_decode(
                "C%3A%5CUsers%5CAna%5CPictures%5CKabanata%201%20%E2%80%94%20caf%C3%A9.png"
            )
            .as_deref(),
            Some("C:\\Users\\Ana\\Pictures\\Kabanata 1 — café.png")
        );
        assert_eq!(percent_decode("plain").as_deref(), Some("plain"));
        assert_eq!(percent_decode("bad%2"), None);
        assert_eq!(percent_decode("bad%zz"), None);
        assert_eq!(percent_decode("%FF"), None);
    }

    #[test]
    fn snapshots_are_listed_newest_first_and_pruned() {
        let (_d, s) = store();
        let a = s.snapshot("one", "session start").unwrap();
        std::thread::sleep(Duration::from_millis(5));
        let b = s.snapshot("two", "periodic").unwrap();
        assert!(a.ends_with("-session-start.whitey"), "{a}");
        let list = s.list().unwrap();
        assert_eq!(list[0].name, b);
        assert_eq!(s.read_backup(&a).unwrap(), "one");
        for i in 0..MAX_BACKUPS + 5 {
            s.snapshot(&format!("{i}"), "p").unwrap();
            std::thread::sleep(Duration::from_millis(2));
        }
        assert_eq!(s.list().unwrap().len(), MAX_BACKUPS);
    }

    #[test]
    fn rejects_path_traversal_in_backup_names() {
        let (_d, s) = store();
        assert!(s.read_backup("../workspace.whitey").is_err());
        assert!(s.read_backup("..\\x.whitey").is_err());
        assert!(s.read_backup("notes.txt").is_err());
    }

    #[test]
    fn pictures_are_stored_once_and_read_back() {
        let (_d, s) = store();
        let name = "0123456789abcdef0123456789abcdef.png";
        s.save_asset(name, b"first").unwrap();
        assert_eq!(s.read_asset(name).unwrap(), b"first");
        // same name means same content: an existing file is left alone
        s.save_asset(name, b"other").unwrap();
        assert_eq!(s.read_asset(name).unwrap(), b"first");
        assert!(s.root().join(ASSET_DIR).join(name).is_file());
        assert!(s.read_asset("fedcba9876543210.png").is_err());
    }

    #[test]
    fn rejects_bad_picture_names_and_sizes() {
        let (_d, s) = store();
        for bad in [
            "../0123456789abcdef.png",
            "..\\0123456789abcdef.png",
            "0123456789abcdef.png/../x",
            "C:0123456789abcdef.png",
            "0123456789ABCDEF.png",
            "0123456789abcdef.exe",
            "0123456789abcdef.png.exe",
            "abc.png",
            "",
        ] {
            assert!(!valid_asset_name(bad), "{bad}");
            assert!(s.save_asset(bad, b"x").is_err(), "{bad}");
            assert!(s.read_asset(bad).is_err(), "{bad}");
        }
        assert!(valid_asset_name("0123456789abcdef.webp"));
        let name = "0123456789abcdef.jpg";
        assert!(s.save_asset(name, b"").is_err());
        assert!(s.save_asset(name, &vec![0u8; MAX_ASSET_BYTES + 1]).is_err());
        assert!(!s.root().join(ASSET_DIR).join(name).exists());
    }

    #[test]
    fn atomic_write_replaces_existing_file() {
        let (_d, s) = store();
        let p = s.root().join("x.whitey");
        atomic_write(&p, b"a").unwrap();
        atomic_write(&p, b"b").unwrap();
        assert_eq!(fs::read_to_string(p).unwrap(), "b");
    }
}
