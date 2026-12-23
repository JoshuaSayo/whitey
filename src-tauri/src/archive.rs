//! One file with every board: a ZIP that holds each board as its own `.whitey` file
//! next to the pictures and fonts the boards use. Everything is copied one file at a
//! time, so a phone never needs the whole backup in memory.
//!
//!   whitey-backup.json   the list of boards (written and checked by src/model/archive.ts)
//!   whitey-extras.json   My Stuff, scripts and preferences (src/model/archive-extras.ts)
//!   boards/<id>.whitey   assets/<hash>.<ext>   fonts/<hash>.<ext>

use super::cleanup::scan_names;
use super::{
    err, valid_asset_name, valid_board_id, valid_font_name, Result, Storage, ASSET_DIR, BOARD_DIR,
    FONT_DIR, MAX_ASSET_BYTES,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs::File;
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use zip::write::{SimpleFileOptions, ZipWriter};
use zip::{CompressionMethod, ZipArchive};

const MANIFEST: &str = "whitey-backup.json";
const EXTRAS: &str = "whitey-extras.json";
const MAX_MANIFEST: u64 = 16 * 1024 * 1024;
/// Same limit as opening a single board file.
const MAX_BOARD: u64 = 512 * 1024 * 1024;
const NOT_A_BACKUP: &str = "This is not a Whitey backup, or the file is damaged.";

/// A board to pack. `previous` takes its previous save when the current one is unreadable.
#[derive(Deserialize)]
pub struct ArchiveBoard {
    pub id: String,
    pub previous: bool,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Packed {
    pub pictures: usize,
    pub fonts: usize,
    /// Pictures and fonts the boards mention that were not on this device.
    pub missing: usize,
}

#[derive(Serialize, Debug)]
pub struct ArchiveInfo {
    pub manifest: String,
    /// Pictures and fonts inside, by name.
    pub files: Vec<String>,
}

pub type OpenArchive = ZipArchive<BufReader<File>>;

fn read_text(archive: &mut OpenArchive, name: &str, max: u64) -> Result<String> {
    let entry = archive.by_name(name).map_err(|_| NOT_A_BACKUP)?;
    let mut text = String::new();
    // Reading to the end also checks the CRC. The limit stops a file that unpacks forever.
    let mut limited = entry.take(max + 1);
    limited
        .read_to_string(&mut text)
        .map_err(err("read backup"))?;
    if text.len() as u64 > max {
        return Err("A file in this backup is too large.".into());
    }
    Ok(text)
}

/// Does the file name match the bytes? Names are the start (or all) of their SHA-256.
fn matches_name(name: &str, bytes: &[u8]) -> bool {
    let digest = ring::digest::digest(&ring::digest::SHA256, bytes);
    let hex: String = digest.as_ref().iter().map(|b| format!("{b:02x}")).collect();
    name.split_once('.')
        .is_some_and(|(stem, _)| hex.starts_with(stem))
}

/// Read a finished backup from start to end, which checks every CRC.
pub fn verify(file: File, entries: usize) -> Result<()> {
    let mut archive =
        ZipArchive::new(BufReader::new(file)).map_err(err("check the finished backup"))?;
    if archive.len() != entries {
        return Err("The finished backup is incomplete.".into());
    }
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(err("check the finished backup"))?;
        io::copy(&mut entry, &mut io::sink()).map_err(err("check the finished backup"))?;
    }
    Ok(())
}

pub fn list(archive: &mut OpenArchive) -> Result<ArchiveInfo> {
    let manifest = read_text(archive, MANIFEST, MAX_MANIFEST)?;
    let files = archive
        .file_names()
        .filter_map(|n| {
            let n = n.ok()?;
            let (dir, name) = n.split_once('/')?;
            let known = (dir == ASSET_DIR && valid_asset_name(name))
                || (dir == FONT_DIR && valid_font_name(name));
            known.then(|| name.to_string())
        })
        .collect();
    Ok(ArchiveInfo { manifest, files })
}

pub fn read_board(archive: &mut OpenArchive, id: &str) -> Result<String> {
    if !valid_board_id(id) {
        return Err("invalid board id".into());
    }
    read_text(archive, &format!("{BOARD_DIR}/{id}.whitey"), MAX_BOARD)
}

/// Backups from before v0.2.7 have no extras.
pub fn read_extras(archive: &mut OpenArchive) -> Result<Option<String>> {
    if archive.index_for_name(EXTRAS).is_none() {
        return Ok(None);
    }
    read_text(archive, EXTRAS, MAX_BOARD).map(Some)
}

impl Storage {
    /// Write the backup to `out`, which only has to accept bytes in order: an Android
    /// document can be a pipe to a cloud drive. Returns the counts and the entry total.
    pub fn pack<W: Write + Seek>(
        &self,
        mut zip: ZipWriter<W>,
        manifest: &str,
        boards: &[ArchiveBoard],
        extras: &str,
    ) -> Result<(Packed, usize)> {
        let text = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        // Pictures are compressed already.
        let stored = text.compression_method(CompressionMethod::Stored);
        let write = "write backup";
        zip.start_file(MANIFEST, text).map_err(err(write))?;
        zip.write_all(manifest.as_bytes()).map_err(err(write))?;
        zip.start_file(EXTRAS, text).map_err(err(write))?;
        zip.write_all(extras.as_bytes()).map_err(err(write))?;
        let mut names = BTreeSet::new();
        scan_names(extras, |name| {
            names.insert(name.to_string());
        });
        for board in boards {
            Self::check_board(&board.id)?;
            let path = if board.previous {
                self.previous_path(&board.id)
            } else {
                self.main_path(&board.id)
            };
            let json = std::fs::read_to_string(path).map_err(err("read board"))?;
            scan_names(&json, |name| {
                names.insert(name.to_string());
            });
            zip.start_file(format!("{BOARD_DIR}/{}.whitey", board.id), text)
                .map_err(err(write))?;
            zip.write_all(json.as_bytes()).map_err(err(write))?;
        }
        let mut packed = Packed::default();
        for name in names {
            let font = valid_font_name(&name);
            let dir = if font { FONT_DIR } else { ASSET_DIR };
            let mut file = match File::open(self.root.join(dir).join(&name)) {
                Ok(f) => f,
                Err(e) if e.kind() == io::ErrorKind::NotFound => {
                    packed.missing += 1;
                    continue;
                }
                Err(e) => return Err(format!("read {name}: {e}")),
            };
            zip.start_file(format!("{dir}/{name}"), stored)
                .map_err(err(write))?;
            io::copy(&mut file, &mut zip).map_err(err(write))?;
            if font {
                packed.fonts += 1;
            } else {
                packed.pictures += 1;
            }
        }
        zip.finish()
            .map_err(err(write))?
            .flush()
            .map_err(err(write))?;
        let entries = 2 + boards.len() + packed.pictures + packed.fonts;
        Ok((packed, entries))
    }

    /// Open a backup for reading. A ZIP is read from its end, so a document that
    /// only streams is first copied to a nameless temporary file.
    pub fn open_archive(&self, mut file: File) -> Result<OpenArchive> {
        if file
            .seek(SeekFrom::End(0))
            .and_then(|_| file.rewind())
            .is_err()
        {
            std::fs::create_dir_all(&self.root).map_err(err("create data folder"))?;
            let mut copy =
                tempfile::tempfile_in(&self.root).map_err(err("make room for the backup"))?;
            io::copy(&mut file, &mut copy).map_err(err("read backup"))?;
            copy.rewind().map_err(err("read backup"))?;
            file = copy;
        }
        ZipArchive::new(BufReader::new(file)).map_err(|_| NOT_A_BACKUP.to_string())
    }

    /// Store pictures and fonts from a backup. Returns the damaged ones, which are
    /// skipped. A full disk stops everything, because each later file would fail too.
    pub fn unpack_files(&self, archive: &mut OpenArchive, names: &[String]) -> Result<Vec<String>> {
        let mut damaged = Vec::new();
        for name in names {
            let font = valid_font_name(name);
            if !font && !valid_asset_name(name) {
                return Err("invalid file name".into());
            }
            let dir = if font { FONT_DIR } else { ASSET_DIR };
            let mut bytes = Vec::new();
            // Fonts and pictures share one size limit.
            let read = archive
                .by_name(&format!("{dir}/{name}"))
                .map_err(io::Error::from)
                .and_then(|e| e.take(MAX_ASSET_BYTES as u64 + 1).read_to_end(&mut bytes));
            if read.is_err()
                || bytes.is_empty()
                || bytes.len() > MAX_ASSET_BYTES
                || !matches_name(name, &bytes)
            {
                damaged.push(name.clone());
            } else if font {
                self.save_font(name, &bytes)?;
            } else {
                self.save_asset(name, &bytes)?;
            }
        }
        Ok(damaged)
    }
}

#[cfg(test)]
mod tests {
    use super::super::MAIN_BOARD;
    use super::*;

    const EXTRA_TEXT: &str = "{\"stuff\":[]}";

    fn store() -> (tempfile::TempDir, Storage) {
        let dir = tempfile::tempdir().unwrap();
        let s = Storage::new(dir.path().join("Whitey"));
        (dir, s)
    }
    fn named(bytes: &[u8], ext: &str) -> String {
        let d = ring::digest::digest(&ring::digest::SHA256, bytes);
        let hex: String = d.as_ref().iter().map(|b| format!("{b:02x}")).collect();
        format!("{hex}.{ext}")
    }
    fn board(id: &str) -> ArchiveBoard {
        ArchiveBoard {
            id: id.into(),
            previous: false,
        }
    }
    /// Pack the way Android does, without seeking, then hand back the file.
    fn streamed(s: &Storage, boards: &[ArchiveBoard]) -> (File, Packed, usize) {
        let mut file = tempfile::tempfile().unwrap();
        let (packed, entries) = s
            .pack(
                ZipWriter::new_stream(file.try_clone().unwrap()),
                "{\"list\":1}",
                boards,
                EXTRA_TEXT,
            )
            .unwrap();
        file.rewind().unwrap();
        (file, packed, entries)
    }

    #[test]
    fn a_backup_moves_every_board_picture_and_font_to_an_empty_device() {
        let (_a, old) = store();
        let (pic, font) = (named(b"picture", "png"), named(b"letters", "ttf"));
        let gone = named(b"gone", "jpg");
        old.save_asset(&pic, b"picture").unwrap();
        old.save_font(&font, b"letters").unwrap();
        old.save_asset(&named(b"unused", "png"), b"unused").unwrap();
        let main = format!("{{\"src\":\"{pic}\",\"photo\":\"{gone}\"}}");
        let other =
            format!("{{\"font\":\"{font}\",\"text\":\"Kabanata 1 café\",\"src\":\"{pic}\"}}");
        old.save(MAIN_BOARD, &main).unwrap();
        old.save("b1x2y3", &other).unwrap();

        let (file, packed, entries) = streamed(&old, &[board(MAIN_BOARD), board("b1x2y3")]);
        assert_eq!(
            packed,
            Packed {
                pictures: 1,
                fonts: 1,
                missing: 1
            }
        );
        verify(file.try_clone().unwrap(), entries).unwrap();

        let (_b, fresh) = store();
        let mut archive = fresh.open_archive(file).unwrap();
        let info = list(&mut archive).unwrap();
        assert_eq!(info.manifest, "{\"list\":1}");
        assert_eq!(info.files.len(), 2);
        assert_eq!(
            read_extras(&mut archive).unwrap().as_deref(),
            Some(EXTRA_TEXT)
        );
        assert_eq!(read_board(&mut archive, MAIN_BOARD).unwrap(), main);
        assert_eq!(read_board(&mut archive, "b1x2y3").unwrap(), other);
        assert!(read_board(&mut archive, "b9999").is_err());
        assert!(read_board(&mut archive, "../x").is_err());
        assert_eq!(
            fresh.unpack_files(&mut archive, &info.files).unwrap(),
            Vec::<String>::new()
        );
        assert_eq!(fresh.read_asset(&pic).unwrap(), b"picture");
        assert_eq!(fresh.read_font(&font).unwrap(), b"letters");
        // Reading a backup never touches a board by itself.
        assert!(fresh.list_boards().unwrap().is_empty());
    }

    #[test]
    fn files_named_only_in_the_extras_come_along_and_old_backups_have_none() {
        let (_d, s) = store();
        let tip = named(b"brush tip", "png");
        s.save_asset(&tip, b"brush tip").unwrap();
        s.save(MAIN_BOARD, "drawing").unwrap();
        let mut file = tempfile::tempfile().unwrap();
        let zip = ZipWriter::new(file.try_clone().unwrap());
        let extras = format!("{{\"files\":[\"{tip}\"]}}");
        let (packed, entries) = s.pack(zip, "{}", &[board(MAIN_BOARD)], &extras).unwrap();
        assert_eq!(packed.pictures, 1);
        verify(file.try_clone().unwrap(), entries).unwrap();
        file.rewind().unwrap();
        let mut archive = s.open_archive(file).unwrap();
        assert_eq!(list(&mut archive).unwrap().files, vec![tip]);
        assert_eq!(read_extras(&mut archive).unwrap(), Some(extras));

        let old = tempfile::tempfile().unwrap();
        let mut zip = ZipWriter::new(old.try_clone().unwrap());
        zip.start_file(MANIFEST, SimpleFileOptions::default())
            .unwrap();
        zip.finish().unwrap();
        let mut archive = s.open_archive(old).unwrap();
        assert_eq!(read_extras(&mut archive).unwrap(), None);
    }

    #[test]
    fn the_previous_save_can_stand_in_for_a_damaged_board() {
        let (_d, s) = store();
        s.save("b1x2y3", "good").unwrap();
        s.save("b1x2y3", "damaged").unwrap();
        let (file, ..) = streamed(
            &s,
            &[ArchiveBoard {
                id: "b1x2y3".into(),
                previous: true,
            }],
        );
        let mut archive = s.open_archive(file).unwrap();
        assert_eq!(read_board(&mut archive, "b1x2y3").unwrap(), "good");
    }

    #[test]
    fn cut_off_and_foreign_files_are_refused() {
        let (_d, s) = store();
        s.save(MAIN_BOARD, "drawing").unwrap();
        let (file, _, entries) = streamed(&s, &[board(MAIN_BOARD)]);
        assert!(verify(file.try_clone().unwrap(), entries + 1).is_err());
        file.set_len(file.metadata().unwrap().len() - 9).unwrap();
        assert!(verify(file.try_clone().unwrap(), entries).is_err());
        assert!(s.open_archive(file).is_err());
        let mut text = tempfile::tempfile().unwrap();
        text.write_all(b"{\"format\":\"whitey\"}").unwrap();
        assert_eq!(s.open_archive(text).err().as_deref(), Some(NOT_A_BACKUP));
    }

    #[test]
    fn a_picture_that_does_not_match_its_name_is_skipped() {
        let (_d, s) = store();
        let (good, bad) = (named(b"good", "png"), named(b"expected", "png"));
        let mut file = tempfile::tempfile().unwrap();
        let mut zip = ZipWriter::new(file.try_clone().unwrap());
        for (name, bytes) in [(&good, b"good"), (&bad, b"evil")] {
            zip.start_file(format!("assets/{name}"), SimpleFileOptions::default())
                .unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
        file.rewind().unwrap();
        let mut archive = s.open_archive(file).unwrap();
        let damaged = s
            .unpack_files(&mut archive, &[bad.clone(), good.clone()])
            .unwrap();
        assert_eq!(damaged, vec![bad.clone()]);
        assert!(s.read_asset(&bad).is_err());
        assert_eq!(s.read_asset(&good).unwrap(), b"good");
        assert!(s
            .unpack_files(&mut archive, &["../../x.png".into()])
            .is_err());
    }

    /// A cloud drive on Android can hand over a pipe, which cannot seek.
    #[cfg(unix)]
    #[test]
    fn a_backup_that_only_streams_is_read_through_a_copy() {
        let (_d, s) = store();
        s.save(MAIN_BOARD, "drawing").unwrap();
        let (mut file, ..) = streamed(&s, &[board(MAIN_BOARD)]);
        let (from, mut to) = io::pipe().unwrap();
        let writer = std::thread::spawn(move || io::copy(&mut file, &mut to).unwrap());
        let mut archive = s
            .open_archive(File::from(std::os::fd::OwnedFd::from(from)))
            .unwrap();
        writer.join().unwrap();
        assert_eq!(read_board(&mut archive, MAIN_BOARD).unwrap(), "drawing");
    }
}
