//! Local, file-based storage for the whiteboard.
//!
//! Layout (under `Documents\Whitey` on Windows, separate from the install folder):
//!   workspace.whitey           the first board ("main", tab 1), replaced atomically on every save
//!   workspace.previous.whitey  a recent known-good save (refreshed at most once a minute)
//!   boards\<id>.whitey         every other board (one file per tab, v0.1.16), with its own
//!   boards\<id>.previous.whitey previous copy
//!   tabs.json                  the open tabs: order, names, which one is showing, recently closed
//!   backups\*.whitey           timestamped snapshots (newest `MAX_BACKUPS` kept per board);
//!                              backups of boards other than "main" end in `~<id>.whitey`
//!   *.corrupt-*.whitey         an unreadable board moved aside, never deleted
//!   assets\<hash>.<ext>        pasted pictures, named by a hash of their bytes. The optional
//!                              cleanup tool checks saved work and session references first.
//!   fonts\<hash>.<ext>         font files she added (v0.1.18), named and kept the same way

#[path = "archive.rs"]
pub mod archive;
#[path = "cleanup.rs"]
mod cleanup;
pub use cleanup::Candidate;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const MAIN_FILE: &str = "workspace.whitey";
pub const PREVIOUS_FILE: &str = "workspace.previous.whitey";
/// The board that lives in `workspace.whitey`: her board from before tabs, and tab 1.
pub const MAIN_BOARD: &str = "main";
pub const BOARD_DIR: &str = "boards";
pub const TABS_FILE: &str = "tabs.json";
pub const BACKUP_DIR: &str = "backups";
pub const MAX_BACKUPS: usize = 60;
pub const ASSET_DIR: &str = "assets";
/// Same limit as MAX_ASSET_BYTES in src/model/assets.ts.
pub const MAX_ASSET_BYTES: usize = 40 * 1024 * 1024;
pub const FONT_DIR: &str = "fonts";
/// Same limit as MAX_FONT_BYTES in src/model/fonts.ts.
pub const MAX_FONT_BYTES: usize = 40 * 1024 * 1024;
const PREVIOUS_REFRESH: Duration = Duration::from_secs(60);

#[derive(Debug, Serialize, PartialEq)]
pub struct WorkspaceFiles {
    pub main: Option<String>,
    pub previous: Option<String>,
}

/// A board file found on disk (to rebuild the tab list if `tabs.json` is lost).
#[derive(Debug, Serialize, PartialEq)]
pub struct BoardFileInfo {
    pub id: String,
    pub modified: u64,
    pub size: u64,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct BackupInfo {
    pub name: String,
    pub modified: u64,
    pub size: u64,
}

pub struct Storage {
    root: PathBuf,
    /// When each board's "previous" copy was last refreshed.
    last_previous: Mutex<HashMap<String, SystemTime>>,
    /// Serializes writes so two saves can never interleave.
    write_lock: Mutex<()>,
    /// Serializes picture writes separately, so a big picture never delays a board save.
    asset_lock: Mutex<HashSet<String>>,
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
    atomic_write_with(path, |tmp| {
        tmp.write_all(data).map_err(err("write temp file"))
    })
}

/// The same for data too big to hold in memory: `fill` writes the temp file. If it
/// fails, the destination keeps what it had.
pub fn atomic_write_with<T>(
    path: &Path,
    fill: impl FnOnce(&mut fs::File) -> Result<T>,
) -> Result<T> {
    let dir = path.parent().ok_or("path has no parent folder")?;
    fs::create_dir_all(dir).map_err(err("create folder"))?;
    // A failed write drops only its own file. Concurrent exports and remnants
    // of an interrupted update must never share the next writer's scratch file.
    let mut tmp = tempfile::Builder::new()
        .prefix(".whitey-")
        .suffix(".tmp")
        .tempfile_in(dir)
        .map_err(err("create temp file"))?;
    let result = fill(tmp.as_file_mut())?;
    tmp.as_file().sync_all().map_err(err("flush temp file"))?;
    tmp.persist(path).map_err(err("replace file"))?;
    Ok(result)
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

/// Board ids name files, so they are "main" or 4 to 32 lowercase letters and digits,
/// nothing that could reach outside the boards folder. Same rule as isBoardId in
/// src/model/tabs.ts.
pub fn valid_board_id(id: &str) -> bool {
    (4..=32).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_digit() || b.is_ascii_lowercase())
}

/// Picture names are a lowercase hex hash plus an image extension, nothing else, so
/// they can never point outside the assets folder. Same rule as ASSET_NAME_RE in
/// src/model/assets.ts.
pub fn valid_asset_name(name: &str) -> bool {
    hash_name_with(name, &["png", "jpg", "gif", "webp"])
}

/// Font file names follow the same rule with a font extension. Same rule as
/// FONT_FILE_RE in src/model/fonts.ts.
pub fn valid_font_name(name: &str) -> bool {
    hash_name_with(name, &["ttf", "otf", "woff", "woff2"])
}

/// A lowercase hex hash (16 to 64 characters), a dot, and one of `exts`.
fn hash_name_with(name: &str, exts: &[&str]) -> bool {
    let Some((stem, ext)) = name.split_once('.') else {
        return false;
    };
    (16..=64).contains(&stem.len())
        && stem
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        && exts.contains(&ext)
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Which board a backup belongs to: the id after `~`, or "main" for untagged
/// (and older) backups. Same rule as backupBoard in src/model/tabs.ts.
pub fn backup_board(name: &str) -> &str {
    name.strip_suffix(".whitey")
        .and_then(|stem| stem.rsplit_once('~'))
        .map(|(_, id)| id)
        .filter(|id| valid_board_id(id))
        .unwrap_or(MAIN_BOARD)
}

impl Storage {
    pub fn new(root: PathBuf) -> Self {
        Storage {
            root,
            last_previous: Mutex::new(HashMap::new()),
            write_lock: Mutex::new(()),
            asset_lock: Mutex::new(HashSet::new()),
        }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn check_board(board: &str) -> Result<()> {
        if valid_board_id(board) {
            Ok(())
        } else {
            Err("invalid board id".into())
        }
    }
    fn main_path(&self, board: &str) -> PathBuf {
        if board == MAIN_BOARD {
            self.root.join(MAIN_FILE)
        } else {
            self.root.join(BOARD_DIR).join(format!("{board}.whitey"))
        }
    }
    /// The board whose live file this is, if it is one of Whitey's own.
    pub fn board_at(&self, path: &Path) -> Option<String> {
        let name = path.file_name()?.to_str()?;
        let id = if name.eq_ignore_ascii_case(MAIN_FILE) {
            MAIN_BOARD.to_owned()
        } else {
            name.to_ascii_lowercase()
                .strip_suffix(".whitey")
                .filter(|id| valid_board_id(id))?
                .to_owned()
        };
        let same = fs::canonicalize(self.main_path(&id)).ok()? == fs::canonicalize(path).ok()?;
        same.then_some(id)
    }
    fn previous_path(&self, board: &str) -> PathBuf {
        if board == MAIN_BOARD {
            self.root.join(PREVIOUS_FILE)
        } else {
            self.root
                .join(BOARD_DIR)
                .join(format!("{board}.previous.whitey"))
        }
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
        let mut active = self
            .asset_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        active.insert(name.to_string());
        if path.is_file() {
            return Ok(());
        }
        atomic_write(&path, data)
    }

    pub fn read_asset(&self, name: &str) -> Result<Vec<u8>> {
        let path = self.asset_path(name)?;
        fs::read(path).map_err(err("read picture"))
    }

    fn font_path(&self, name: &str) -> Result<PathBuf> {
        if !valid_font_name(name) {
            return Err("invalid font name".into());
        }
        Ok(self.root.join(FONT_DIR).join(name))
    }

    /// Store a font file she added. Like pictures, the name is a hash of the bytes,
    /// so an existing file already holds them and is left alone.
    pub fn save_font(&self, name: &str, data: &[u8]) -> Result<()> {
        let path = self.font_path(name)?;
        if data.is_empty() || data.len() > MAX_FONT_BYTES {
            return Err("font file is empty or too large".into());
        }
        let mut active = self
            .asset_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        active.insert(name.to_string());
        if path.is_file() {
            return Ok(());
        }
        atomic_write(&path, data)
    }

    pub fn read_font(&self, name: &str) -> Result<Vec<u8>> {
        let path = self.font_path(name)?;
        fs::read(path).map_err(err("read font"))
    }

    pub fn load(&self, board: &str) -> Result<WorkspaceFiles> {
        Self::check_board(board)?;
        fs::create_dir_all(&self.root).map_err(err("create data folder"))?;
        Ok(WorkspaceFiles {
            main: read_opt(&self.main_path(board))?,
            previous: read_opt(&self.previous_path(board))?,
        })
    }

    pub fn save(&self, board: &str, json: &str) -> Result<()> {
        Self::check_board(board)?;
        let _guard = self
            .write_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        let main = self.main_path(board);
        // Refresh the "previous" copy from the current main file before replacing it.
        if main.exists() {
            let mut last = self
                .last_previous
                .lock()
                .map_err(|_| "storage lock poisoned")?;
            let due = last.get(board).map_or(true, |t| {
                t.elapsed().unwrap_or(PREVIOUS_REFRESH) >= PREVIOUS_REFRESH
            });
            if due {
                let current = fs::read(&main).map_err(err("read current board"))?;
                atomic_write(&self.previous_path(board), &current)?;
                last.insert(board.to_string(), SystemTime::now());
            }
        }
        atomic_write(&main, json.as_bytes())
    }

    /// Move a board's file aside so a damaged board is preserved for recovery.
    pub fn quarantine(&self, board: &str) -> Result<Option<String>> {
        Self::check_board(board)?;
        let _guard = self
            .write_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        let main = self.main_path(board);
        if !main.exists() {
            return Ok(None);
        }
        let stamp = file_stamp(local_now(), false);
        let base = if board == MAIN_BOARD {
            format!("workspace.corrupt-{stamp}")
        } else {
            format!("{BOARD_DIR}/{board}.corrupt-{stamp}")
        };
        // The clock can repeat. Keep every damaged file, even on a quick
        // second recovery of this board. Writers share the lock above.
        let mut name = format!("{base}.whitey");
        let mut suffix = 1;
        while self
            .root
            .join(&name)
            .try_exists()
            .map_err(err("check recovery path"))?
        {
            name = format!("{base}-{suffix}.whitey");
            suffix += 1;
        }
        fs::rename(&main, self.root.join(&name)).map_err(err("move damaged board"))?;
        Ok(Some(name))
    }

    /// The board files on disk, "main" first if it exists, then the others by id.
    pub fn list_boards(&self) -> Result<Vec<BoardFileInfo>> {
        let info = |id: &str, path: &Path| -> Result<BoardFileInfo> {
            let meta = fs::metadata(path).map_err(err("read board details"))?;
            Ok(BoardFileInfo {
                id: id.to_string(),
                modified: modified_ms(&meta),
                size: meta.len(),
            })
        };
        let mut out = Vec::new();
        let main = self.main_path(MAIN_BOARD);
        if main.try_exists().map_err(err("check main board"))? {
            out.push(info(MAIN_BOARD, &main)?);
        }
        let entries = match fs::read_dir(self.root.join(BOARD_DIR)) {
            Ok(e) => e,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(out),
            Err(e) => return Err(format!("list boards: {e}")),
        };
        let mut others = Vec::new();
        for entry in entries {
            let entry = entry.map_err(err("read board entry"))?;
            let name = entry.file_name();
            let Some(id) = name.to_str().and_then(|n| n.strip_suffix(".whitey")) else {
                continue;
            };
            if valid_board_id(id) && id != MAIN_BOARD {
                others.push(info(id, &entry.path())?);
            }
        }
        others.sort_by(|a, b| a.id.cmp(&b.id));
        out.extend(others);
        Ok(out)
    }

    // Time-lapse is optional, local to one board, and never part of a .whitey file.
    pub fn load_replay(&self, board: &str) -> Result<Option<String>> {
        Self::check_board(board)?;
        let file = self.root.join("replays").join(format!("{board}.json"));
        if file.metadata().is_ok_and(|m| m.len() > 16 * 1024 * 1024) {
            return Err("recording is too large".into());
        }
        read_opt(&file)
    }

    pub fn save_replay(&self, board: &str, json: Option<&str>) -> Result<()> {
        Self::check_board(board)?;
        let _guard = self
            .write_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        let file = self.root.join("replays").join(format!("{board}.json"));
        if let Some(data) = json {
            if data.len() > 16 * 1024 * 1024 {
                return Err("recording is too large".into());
            }
            return atomic_write(&file, data.as_bytes());
        }
        match fs::remove_file(file) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("remove recording: {e}")),
        }
    }

    pub fn load_tabs(&self) -> Result<Option<String>> {
        read_opt(&self.root.join(TABS_FILE))
    }

    pub fn save_tabs(&self, json: &str) -> Result<()> {
        if json.len() > 4 * 1024 * 1024 {
            return Err("tab list is too large".into());
        }
        atomic_write(&self.root.join(TABS_FILE), json.as_bytes())
    }

    /// Write a timestamped backup of a board. Backups of boards other than "main"
    /// end in `~<id>.whitey`, so each board keeps (and prunes) its own.
    pub fn snapshot(&self, json: &str, reason: &str, board: &str) -> Result<String> {
        Self::check_board(board)?;
        let _guard = self
            .write_lock
            .lock()
            .map_err(|_| "storage lock poisoned")?;
        let dir = self.backup_dir();
        fs::create_dir_all(&dir).map_err(err("create backups folder"))?;
        let tag = if board == MAIN_BOARD {
            String::new()
        } else {
            format!("~{board}")
        };
        let end = format!("-{}{tag}.whitey", sanitize_reason(reason));
        let name = format!("{}{end}", file_stamp(local_now(), true));
        // The last backup made for the same reason, if nothing changed since.
        // It makes room, so opening an unedited board never pushes out older ones.
        let same = self
            .list()?
            .into_iter()
            .find(|b| b.name.ends_with(&end) && backup_board(&b.name) == board && b.name != name);
        let same = same.filter(|b| {
            b.size == json.len() as u64 && self.read_backup(&b.name).is_ok_and(|old| old == json)
        });
        atomic_write(&dir.join(&name), json.as_bytes())?;
        if let Some(old) = same {
            let _ = fs::remove_file(dir.join(old.name));
        }
        self.prune(MAX_BACKUPS, board)?;
        Ok(name)
    }

    fn prune(&self, keep: usize, board: &str) -> Result<()> {
        let mut names: Vec<String> = self
            .list()?
            .into_iter()
            .map(|b| b.name)
            .filter(|n| backup_board(n) == board)
            .collect();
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
                Some(BackupInfo {
                    name,
                    modified: modified_ms(&meta),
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

// Match existing filenames so backups still sort chronologically. A missing
// system time zone must never prevent a recovery copy.
fn local_now() -> time::OffsetDateTime {
    time::OffsetDateTime::now_local().unwrap_or_else(|_| time::OffsetDateTime::now_utc())
}

fn file_stamp(when: time::OffsetDateTime, include_millis: bool) -> String {
    let (year, month, day) = when.to_calendar_date();
    let (hour, minute, second, ms) = when.to_hms_milli();
    let month = month as u8;
    let stamp = format!("{year:04}{month:02}{day:02}-{hour:02}{minute:02}{second:02}");
    if include_millis {
        format!("{stamp}-{ms:03}")
    } else {
        stamp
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
    fn backup_names_keep_local_date_order_and_millisecond_padding() {
        let when = time::OffsetDateTime::from_unix_timestamp(0)
            .unwrap()
            .to_offset(time::UtcOffset::from_hms(8, 0, 0).unwrap())
            .replace_millisecond(7)
            .unwrap();
        assert_eq!(file_stamp(when, false), "19700101-080000");
        assert_eq!(file_stamp(when, true), "19700101-080000-007");
    }

    #[test]
    fn first_run_has_no_files() {
        let (_d, s) = store();
        assert_eq!(
            s.load(MAIN_BOARD).unwrap(),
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
        s.save(MAIN_BOARD, "v1").unwrap();
        assert_eq!(s.load(MAIN_BOARD).unwrap().main.as_deref(), Some("v1"));
        assert_eq!(s.load(MAIN_BOARD).unwrap().previous, None);
        s.save(MAIN_BOARD, "v2").unwrap();
        let f = s.load(MAIN_BOARD).unwrap();
        assert_eq!(f.main.as_deref(), Some("v2"));
        assert_eq!(f.previous.as_deref(), Some("v1"));
        // previous is refreshed at most once a minute
        s.save(MAIN_BOARD, "v3").unwrap();
        assert_eq!(s.load(MAIN_BOARD).unwrap().previous.as_deref(), Some("v1"));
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
        assert_eq!(s.quarantine(MAIN_BOARD).unwrap(), None);
        s.save(MAIN_BOARD, "garbage").unwrap();
        let name = s.quarantine(MAIN_BOARD).unwrap().unwrap();
        assert!(name.starts_with("workspace.corrupt-"));
        assert_eq!(s.load(MAIN_BOARD).unwrap().main, None);
        assert_eq!(fs::read_to_string(s.root().join(name)).unwrap(), "garbage");
    }

    #[test]
    fn separate_damaged_files_keep_their_original_contents() {
        let (_d, s) = store();
        for id in [MAIN_BOARD, "other"] {
            let mut saved = Vec::new();
            for text in ["incomplete", "different"] {
                s.save(id, text).unwrap();
                saved.push(s.quarantine(id).unwrap().unwrap());
            }
            assert_ne!(saved[0], saved[1]);
            assert_eq!(
                fs::read_to_string(s.root().join(&saved[0])).unwrap(),
                "incomplete"
            );
            assert_eq!(
                fs::read_to_string(s.root().join(&saved[1])).unwrap(),
                "different"
            );
        }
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
        let a = s.snapshot("one", "session start", MAIN_BOARD).unwrap();
        std::thread::sleep(Duration::from_millis(5));
        let b = s.snapshot("two", "periodic", MAIN_BOARD).unwrap();
        assert!(a.ends_with("-session-start.whitey"), "{a}");
        let list = s.list().unwrap();
        assert_eq!(list[0].name, b);
        assert_eq!(s.read_backup(&a).unwrap(), "one");
        for i in 0..MAX_BACKUPS + 5 {
            s.snapshot(&format!("{i}"), "p", MAIN_BOARD).unwrap();
            std::thread::sleep(Duration::from_millis(2));
        }
        assert_eq!(s.list().unwrap().len(), MAX_BACKUPS);
    }

    #[test]
    fn opening_an_unedited_board_again_keeps_its_older_backups() {
        let (_d, s) = store();
        let work = s.snapshot("older work", "periodic", "b1x2y3").unwrap();
        for _ in 0..MAX_BACKUPS {
            for reason in ["before-upgrade-from-v30", "session-start"] {
                s.snapshot("unedited", reason, "b1x2y3").unwrap();
                std::thread::sleep(Duration::from_millis(2));
            }
        }
        assert_eq!(s.read_backup(&work).unwrap(), "older work");
        assert_eq!(s.list().unwrap().len(), 3);
        s.snapshot("edited", "session-start", "b1x2y3").unwrap();
        s.snapshot("edited", "session-start", MAIN_BOARD).unwrap();
        assert_eq!(s.list().unwrap().len(), 5);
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
    fn fonts_are_stored_once_in_their_own_folder() {
        let (_d, s) = store();
        let name = "0123456789abcdef0123456789abcdef.ttf";
        s.save_font(name, b"first").unwrap();
        s.save_font(name, b"other").unwrap();
        assert_eq!(s.read_font(name).unwrap(), b"first");
        assert!(s.root().join(FONT_DIR).join(name).is_file());
        assert!(s.read_font("fedcba9876543210.otf").is_err());
        for bad in [
            "../0123456789abcdef.ttf",
            "..\\0123456789abcdef.ttf",
            "0123456789abcdef.png",
            "0123456789abcdef.ttf.exe",
            "0123456789ABCDEF.ttf",
            "font.ttf",
        ] {
            assert!(!valid_font_name(bad), "{bad}");
            assert!(s.save_font(bad, b"x").is_err(), "{bad}");
            assert!(s.read_font(bad).is_err(), "{bad}");
        }
        for ok in [
            "0123456789abcdef.otf",
            "0123456789abcdef.woff",
            "0123456789abcdef.woff2",
        ] {
            assert!(valid_font_name(ok), "{ok}");
        }
        // a font name is not a picture name, and the other way round
        assert!(!valid_asset_name(name));
        assert!(!valid_font_name("0123456789abcdef.png"));
        let big = "0123456789abcdef.otf";
        assert!(s.save_font(big, b"").is_err());
        assert!(s.save_font(big, &vec![0u8; MAX_FONT_BYTES + 1]).is_err());
    }

    #[test]
    fn interrupted_save_is_ignored_and_cannot_occupy_the_next_save_path() {
        let (_d, s) = store();
        s.save(MAIN_BOARD, "last complete board").unwrap();
        let leftover = s.root().join(".workspace.whitey.tmp");
        fs::write(&leftover, "interrupted bytes").unwrap();
        let reopened = Storage::new(s.root().to_owned());
        assert_eq!(
            reopened.load(MAIN_BOARD).unwrap().main.as_deref(),
            Some("last complete board")
        );
        reopened.save(MAIN_BOARD, "resumed").unwrap();
        assert_eq!(fs::read_to_string(leftover).unwrap(), "interrupted bytes");
        let files = reopened.load(MAIN_BOARD).unwrap();
        assert_eq!(files.main.as_deref(), Some("resumed"));
        assert_eq!(files.previous.as_deref(), Some("last complete board"));
    }

    #[test]
    fn failed_replacement_does_not_leave_a_full_board_behind() {
        let dir = tempfile::tempdir().unwrap();
        let destination = dir.path().join("occupied.whitey");
        fs::create_dir(&destination).unwrap();
        let original = destination.join("keep");
        fs::write(&original, b"unchanged").unwrap();
        assert!(atomic_write(&destination, &[7; 131072]).is_err());
        assert_eq!(fs::read(original).unwrap(), b"unchanged");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn atomic_write_replaces_existing_file() {
        let (_d, s) = store();
        let p = s.root().join("x.whitey");
        atomic_write(&p, b"a").unwrap();
        atomic_write(&p, b"b").unwrap();
        assert_eq!(fs::read_to_string(p).unwrap(), "b");
    }

    #[test]
    fn recordings_are_independent_and_bounded() {
        let (_d, s) = store();
        s.save(MAIN_BOARD, "drawing").unwrap();
        s.save_replay(MAIN_BOARD, Some("first")).unwrap();
        s.save_replay("b123", Some("second")).unwrap();
        assert!(s.save_replay("../bad", None).is_err());
        assert!(s.load_replay("/bad").is_err());
        assert!(s
            .save_replay("b123", Some(&"a".repeat(16_777_217)))
            .is_err());
        s.save_replay(MAIN_BOARD, None).unwrap();
        assert_eq!(s.load_replay(MAIN_BOARD).unwrap(), None);
        assert_eq!(s.load_replay("b123").unwrap().as_deref(), Some("second"));
        assert_eq!(s.load(MAIN_BOARD).unwrap().main.as_deref(), Some("drawing"));
        assert_eq!(s.list_boards().unwrap().len(), 1);
    }

    #[test]
    fn each_board_has_its_own_file_and_previous_copy() {
        let (_d, s) = store();
        s.save(MAIN_BOARD, "main v1").unwrap();
        s.save("b1x2y3", "other v1").unwrap();
        s.save("b1x2y3", "other v2").unwrap();
        assert_eq!(s.load(MAIN_BOARD).unwrap().main.as_deref(), Some("main v1"));
        let other = s.load("b1x2y3").unwrap();
        assert_eq!(other.main.as_deref(), Some("other v2"));
        assert_eq!(other.previous.as_deref(), Some("other v1"));
        assert!(s.root().join(MAIN_FILE).is_file());
        assert!(s.root().join(BOARD_DIR).join("b1x2y3.whitey").is_file());
        // only a board's live file counts as that board, not a copy of it
        assert_eq!(
            s.board_at(&s.root().join(MAIN_FILE)).as_deref(),
            Some("main")
        );
        let own = s.root().join(BOARD_DIR).join("b1x2y3.whitey");
        assert_eq!(s.board_at(&own).as_deref(), Some("b1x2y3"));
        let copy = s.root().join("b1x2y3.whitey");
        fs::copy(&own, &copy).unwrap();
        assert_eq!(s.board_at(&copy), None);
        assert_eq!(
            s.board_at(&own.with_file_name("b1x2y3.previous.whitey")),
            None
        );
        fs::remove_file(copy).unwrap();
        // a board that was never saved is empty, not an error
        assert_eq!(
            s.load("bnew1").unwrap(),
            WorkspaceFiles {
                main: None,
                previous: None
            }
        );
        let ids: Vec<String> = s.list_boards().unwrap().into_iter().map(|b| b.id).collect();
        assert_eq!(ids, vec!["main", "b1x2y3"]);
        // damaged boards are moved aside inside the boards folder
        let name = s.quarantine("b1x2y3").unwrap().unwrap();
        assert!(name.starts_with("boards/b1x2y3.corrupt-"), "{name}");
        assert_eq!(s.load("b1x2y3").unwrap().main, None);
        let ids: Vec<String> = s.list_boards().unwrap().into_iter().map(|b| b.id).collect();
        assert_eq!(ids, vec!["main"]);
    }

    #[test]
    fn rejects_board_ids_that_could_leave_the_folder() {
        let (_d, s) = store();
        for bad in [
            "",
            "../x",
            "..\\x",
            "a/b",
            "ABCD",
            "abc",
            "b1.x2",
            "b1 x2",
            &"a".repeat(33),
        ] {
            assert!(!valid_board_id(bad), "{bad}");
            assert!(s.load(bad).is_err(), "{bad}");
            assert!(s.save(bad, "x").is_err(), "{bad}");
            assert!(s.snapshot("x", "p", bad).is_err(), "{bad}");
        }
        assert!(valid_board_id(MAIN_BOARD));
        assert!(valid_board_id("bm4k2x9q"));
    }

    #[test]
    fn backups_are_tagged_and_pruned_per_board() {
        let (_d, s) = store();
        let main = s.snapshot("m", "session start", MAIN_BOARD).unwrap();
        let other = s.snapshot("o", "periodic", "b1x2y3").unwrap();
        assert!(!main.contains('~'), "{main}");
        assert!(other.ends_with("-periodic~b1x2y3.whitey"), "{other}");
        assert_eq!(backup_board(&main), MAIN_BOARD);
        assert_eq!(backup_board(&other), "b1x2y3");
        assert_eq!(
            backup_board("20261201-101010-000-periodic.whitey"),
            MAIN_BOARD
        );
        assert_eq!(s.read_backup(&other).unwrap(), "o");
        for i in 0..MAX_BACKUPS + 3 {
            s.snapshot(&format!("{i}"), "p", "b1x2y3").unwrap();
            std::thread::sleep(Duration::from_millis(2));
        }
        let list = s.list().unwrap();
        let count = |b: &str| list.iter().filter(|x| backup_board(&x.name) == b).count();
        assert_eq!(count("b1x2y3"), MAX_BACKUPS);
        // another board's backups never push out the main board's
        assert_eq!(count(MAIN_BOARD), 1);
    }

    #[test]
    fn tab_list_round_trips() {
        let (_d, s) = store();
        assert_eq!(s.load_tabs().unwrap(), None);
        s.save_tabs("{\"tabs\":[]}").unwrap();
        assert_eq!(s.load_tabs().unwrap().as_deref(), Some("{\"tabs\":[]}"));
        assert!(s.save_tabs(&"x".repeat(5 * 1024 * 1024)).is_err());
    }
}
