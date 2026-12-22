//! Scan only Whitey's managed files. This is invoked by Preferences, never by autosave.
use super::{
    err, valid_asset_name, valid_font_name, Result, Storage, ASSET_DIR, BACKUP_DIR, BOARD_DIR,
    FONT_DIR,
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Debug, PartialEq, Eq, Clone)]
pub struct Candidate {
    name: String,
    bytes: u64,
    modified: u64,
}

fn files(dir: &Path) -> Result<Vec<PathBuf>> {
    let meta = match fs::symlink_metadata(dir) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e.to_string()),
        Ok(m) => m,
    };
    if !meta.is_dir() || linked(&meta) {
        return Err("Cannot review a linked folder.".into());
    }
    fs::read_dir(dir)
        .map_err(err("read folder"))?
        .map(|e| {
            e.map(|entry| entry.path())
                .map_err(err("read folder entry"))
        })
        .collect()
}

fn linked(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return true;
        } // reparse point, including junctions
    }
    meta.is_symlink()
}

/// Every picture and font name a saved file mentions.
pub(super) fn scan_names(json: &str, mut found: impl FnMut(&str)) {
    // Whitey writes ASCII asset keys and values literally. Decode escaped strings
    // too for portable files written by other JSON encoders.
    fn visit(v: &serde_json::Value, found: &mut dyn FnMut(&str)) {
        match v {
            serde_json::Value::String(s) if valid_asset_name(s) || valid_font_name(s) => found(s),
            serde_json::Value::Array(items) => {
                for i in items {
                    visit(i, found)
                }
            }
            serde_json::Value::Object(items) => {
                for (k, i) in items {
                    if valid_asset_name(k) || valid_font_name(k) {
                        found(k);
                    }
                    visit(i, found);
                }
            }
            _ => {}
        }
    }
    if json.contains("\\u") {
        if let Ok(doc) = serde_json::from_str(json) {
            return visit(&doc, &mut found);
        }
    }
    for token in json.split('"') {
        if valid_asset_name(token) || valid_font_name(token) {
            found(token);
        }
    }
}

fn protect(file: &Path, keep: &mut HashSet<String>) -> Result<()> {
    let meta = fs::symlink_metadata(file).map_err(err("inspect saved work"))?;
    if !meta.is_file() || linked(&meta) || meta.len() > 64 * 1024 * 1024 {
        return Err("A saved file could not be checked safely. Nothing was removed.".into());
    }
    // Scan one document at a time without allocating a second board full of points.
    let json = fs::read_to_string(file).map_err(err("read saved work"))?;
    serde_json::from_str::<serde::de::IgnoredAny>(&json).map_err(|_| {
        "A saved file is damaged. Cleanup is paused to protect its pictures and fonts.".to_string()
    })?;
    scan_names(&json, |name| {
        if !keep.contains(name) {
            keep.insert(name.to_owned());
        }
    });
    Ok(())
}

impl Storage {
    /// A preview is inert. For removal, re-scan under both locks and require an
    /// exact match. No path from the webview is ever used to construct a filename.
    pub fn review_files(
        &self,
        settings: &Path,
        protected: Vec<String>,
        reviewed: Option<Vec<Candidate>>,
    ) -> Result<Vec<Candidate>> {
        let _boards = self
            .write_lock
            .lock()
            .map_err(|_| "board storage unavailable")?;
        let session = self
            .asset_lock
            .lock()
            .map_err(|_| "picture storage unavailable")?;
        let mut keep: HashSet<_> = protected.into_iter().collect();
        keep.extend(session.iter().cloned());
        for folder in ["", BOARD_DIR, BACKUP_DIR, "replays"] {
            for path in files(&self.root.join(folder))? {
                if path.extension().is_some_and(|e| {
                    e.eq_ignore_ascii_case("whitey") || e.eq_ignore_ascii_case("json")
                }) {
                    protect(&path, &mut keep)?;
                }
            }
        }
        if settings.try_exists().map_err(err("inspect preferences"))? {
            protect(settings, &mut keep)?;
        }
        let mut found = vec![];
        for folder in [ASSET_DIR, FONT_DIR] {
            for path in files(&self.root.join(folder))? {
                let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                let managed = if folder == ASSET_DIR {
                    valid_asset_name(name)
                } else {
                    valid_font_name(name)
                };
                if !managed || keep.contains(name) {
                    continue;
                }
                let meta = fs::symlink_metadata(&path).map_err(err("inspect picture or font"))?;
                if !meta.is_file() || linked(&meta) {
                    continue;
                }
                found.push((
                    Candidate {
                        name: name.to_string(),
                        bytes: meta.len(),
                        modified: super::modified_ms(&meta),
                    },
                    path,
                ));
            }
        }
        found.sort_by(|a, b| a.0.name.cmp(&b.0.name));
        if let Some(approved) = reviewed {
            if !found.iter().map(|(c, _)| c).eq(approved.iter()) {
                return Err(
                    "The file list changed. Review it again before removing anything.".into(),
                );
            }
            for (_, path) in &found {
                fs::remove_file(path).map_err(err("could not finish cleanup"))?;
            }
        }
        Ok(found.into_iter().map(|(c, _)| c).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn setup() -> (tempfile::TempDir, Storage, PathBuf) {
        let temp = tempfile::tempdir().unwrap();
        let store = Storage::new(temp.path().to_path_buf());
        for d in [ASSET_DIR, FONT_DIR, BOARD_DIR, BACKUP_DIR, "replays"] {
            fs::create_dir(temp.path().join(d)).unwrap();
        }
        let settings = temp.path().join("prefs");
        (temp, store, settings)
    }
    #[test]
    fn keep_all_documents_settings_session_and_history() {
        let (dir, s, settings) = setup();
        let root = dir.path();
        for (i, file) in [
            "workspace.whitey",
            "workspace.previous.whitey",
            "boards/abcd.whitey",
            "backups/older.whitey",
            "replays/main.json",
            "prefs",
        ]
        .iter()
        .enumerate()
        {
            let name = format!("{i:064x}.png");
            fs::write(root.join(ASSET_DIR).join(&name), [1]).unwrap();
            fs::write(
                root.join(file),
                format!(r#"{{"hidden":true,"nested":[{{"photo":"{name}"}}]}}"#),
            )
            .unwrap();
        }
        let active = "abababababababab.png";
        s.save_asset(active, &[1]).unwrap();
        let undo = "abcdef0123456789.woff";
        fs::write(root.join(FONT_DIR).join(undo), [3]).unwrap();
        let unused = "aaaabbbbccccdddd.ttf";
        let path = root.join(FONT_DIR).join(unused);
        fs::write(&path, [2]).unwrap();
        let keep = vec![undo.to_string()];
        let list = s.review_files(&settings, keep.clone(), None).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, unused);
        assert!(path.exists());
        s.review_files(&settings, keep, Some(list)).unwrap();
        assert!(!path.exists());
        assert_eq!(s.read_asset(active).unwrap(), [1]);
        assert_eq!(s.read_font(undo).unwrap(), [3]);
    }
    #[test]
    fn changed_review_or_broken_board_never_removes_files() {
        let (dir, s, settings) = setup();
        let file = dir.path().join(ASSET_DIR).join("aaaabbbbccccdddd.png");
        fs::write(&file, [1]).unwrap();
        let list = s.review_files(&settings, vec![], None).unwrap();
        s.save("main", r#"{"photo":"aaaabbbbccccdddd.png"}"#)
            .unwrap();
        assert!(s.review_files(&settings, vec![], Some(list)).is_err());
        s.save("main", "{").unwrap();
        assert!(s.review_files(&settings, vec![], None).is_err());
        assert!(file.exists());
    }
}
