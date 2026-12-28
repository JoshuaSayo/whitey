//! Handwriting recognition for Find (see src/model/ink.ts for how pen strokes are
//! grouped into lines and src/editor/ink-index.ts for when lines are read).
//!
//! - Windows: the recognizer built into Windows (offline), in `ink/win.rs`.
//! - Android: Google ML Kit Digital Ink, through the Kotlin `InkPlugin`
//!   (gen/android/app/src/main/java/io/github/joshuasayo/whitey/InkPlugin.kt).
//!   Its language models are downloaded once, only after she agrees.
//! - Linux: a small reader that ships inside Whitey (offline), in `ink/linux.rs`.
//! - Anywhere else: not available; Find searches typed text only.

use serde::{Deserialize, Serialize};

#[cfg(target_os = "linux")]
mod linux;
#[cfg(windows)]
mod win;
#[cfg(target_os = "linux")]
use linux as native;
#[cfg(windows)]
use win as native;

/// What the web layer is told about handwriting search on this device.
#[derive(Serialize, Deserialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct InkStatus {
    pub available: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub needs_download: bool,
    /// "no-recognizer" (Windows has no handwriting feature installed), "unsupported", "error".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub languages: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub download_size: Option<String>,
}

#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
impl InkStatus {
    fn ready(languages: Vec<String>) -> Self {
        Self {
            available: true,
            languages,
            ..Self::default()
        }
    }

    fn unavailable(reason: &str) -> Self {
        Self {
            reason: Some(reason.to_string()),
            ..Self::default()
        }
    }
}

/// Lines per call, and points per call, so one request can't stall the app.
const MAX_GROUPS: usize = 64;
const MAX_POINTS: usize = 400_000;
/// Guesses kept per line.
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
const MAX_LINE_CANDIDATES: usize = 12;

/// Each group is one line of handwriting: strokes as flat [x0, y0, x1, y1, ...] lists.
pub type InkGroups = Vec<Vec<Vec<f32>>>;

fn check_groups(groups: &InkGroups) -> Result<(), String> {
    if groups.len() > MAX_GROUPS {
        return Err(format!("too many lines at once (at most {MAX_GROUPS})"));
    }
    let points: usize = groups.iter().flatten().map(|s| s.len() / 2).sum();
    if points > MAX_POINTS {
        return Err("too much handwriting at once".into());
    }
    if groups.iter().flatten().flatten().any(|v| !v.is_finite()) {
        return Err("bad stroke coordinates".into());
    }
    Ok(())
}

/// Turn per-word guesses into whole-line guesses: the line made of each word's
/// best guess first, then the same line with one word swapped for its next-best
/// guess, and so on, at most `max` lines. Find matches words inside any of them.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn combine_word_candidates(words: &[Vec<String>], max: usize) -> Vec<String> {
    let words: Vec<Vec<&str>> = words
        .iter()
        .map(|w| {
            w.iter()
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .filter(|w: &Vec<&str>| !w.is_empty())
        .collect();
    if words.is_empty() || max == 0 {
        return Vec::new();
    }
    let best: Vec<&str> = words.iter().map(|w| w[0]).collect();
    let mut out = vec![best.join(" ")];
    let deepest = words.iter().map(|w| w.len()).max().unwrap_or(1);
    'outer: for rank in 1..deepest {
        for (i, w) in words.iter().enumerate() {
            let Some(alt) = w.get(rank) else { continue };
            let mut line = best.clone();
            line[i] = alt;
            let line = line.join(" ");
            if !out.contains(&line) {
                out.push(line);
                if out.len() >= max {
                    break 'outer;
                }
            }
        }
    }
    out
}

/// Read every line with `read`, which gets the lines that are left and adds the guesses for as many as it can.
/// When it stops early, it goes on from there. A line that stops it twice has no guesses.
#[cfg_attr(not(windows), allow(dead_code))]
fn read_all(
    groups: &[Vec<Vec<f32>>],
    mut read: impl FnMut(&[Vec<Vec<f32>>], &mut Vec<Vec<String>>) -> Result<(), String>,
) -> Result<Vec<Vec<String>>, String> {
    let mut done = Vec::new();
    let mut again = false;
    while done.len() < groups.len() {
        let before = done.len();
        read(&groups[before..], &mut done)?;
        let stuck = done.len() == before;
        if stuck && again {
            done.push(Vec::new());
        }
        again = stuck && !again;
    }
    Ok(done)
}

/// True in the process that only reads handwriting for the app, once it has finished.
#[cfg(windows)]
pub fn is_reader() -> bool {
    let reader = std::env::args_os().nth(1).is_some_and(|a| a == win::READER);
    if reader {
        win::read_for_app();
    }
    reader
}

#[cfg(target_os = "android")]
mod android {
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::{Manager, Runtime};

    pub struct MobileInk<R: Runtime>(pub PluginHandle<R>);

    /// Registers the Kotlin InkPlugin (ML Kit) that the ink_* commands call.
    pub fn init<R: Runtime>() -> TauriPlugin<R> {
        Builder::new("ink")
            .setup(|app, api| {
                let handle =
                    api.register_android_plugin("io.github.joshuasayo.whitey", "InkPlugin")?;
                app.manage(MobileInk(handle));
                Ok(())
            })
            .build()
    }
}

#[cfg(target_os = "android")]
pub use android::init;

#[cfg(target_os = "android")]
fn mobile(
    app: &tauri::AppHandle,
) -> Result<tauri::State<'_, android::MobileInk<tauri::Wry>>, String> {
    use tauri::Manager;
    app.try_state::<android::MobileInk<tauri::Wry>>()
        .ok_or_else(|| "handwriting plugin not loaded".to_string())
}

#[derive(Deserialize)]
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
struct Recognized {
    results: Vec<Vec<String>>,
}

/// Can this device read handwriting? Never fails: problems come back as a reason.
#[tauri::command]
pub async fn ink_status(app: tauri::AppHandle) -> InkStatus {
    let _ = &app;
    #[cfg(any(windows, target_os = "linux"))]
    {
        tauri::async_runtime::spawn_blocking(native::status)
            .await
            .unwrap_or_else(|_| InkStatus::unavailable("error"))
    }
    #[cfg(target_os = "android")]
    {
        let status = match mobile(&app) {
            Ok(m) => {
                m.0.run_mobile_plugin_async::<InkStatus>("status", serde_json::json!({}))
                    .await
                    .map_err(|e| e.to_string())
            }
            Err(e) => Err(e),
        };
        status.unwrap_or_else(|e| {
            eprintln!("handwriting status: {e}");
            InkStatus::unavailable("error")
        })
    }
    #[cfg(not(any(windows, target_os = "linux", target_os = "android")))]
    {
        InkStatus::unavailable("unsupported")
    }
}

/// Android: download the handwriting models (she agreed first). Elsewhere nothing to download.
#[tauri::command]
pub async fn ink_download(app: tauri::AppHandle) -> Result<(), String> {
    let _ = &app;
    #[cfg(target_os = "android")]
    {
        mobile(&app)?
            .0
            .run_mobile_plugin_async::<serde_json::Value>("download", serde_json::json!({}))
            .await
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        Ok(())
    }
}

/// Read lines of handwriting; returns the guesses for each line, most likely first.
#[tauri::command]
pub async fn ink_recognize(
    app: tauri::AppHandle,
    groups: InkGroups,
) -> Result<Vec<Vec<String>>, String> {
    let _ = &app;
    check_groups(&groups)?;
    #[cfg(any(windows, target_os = "linux"))]
    {
        tauri::async_runtime::spawn_blocking(move || native::recognize(&groups))
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(target_os = "android")]
    {
        mobile(&app)?
            .0
            .run_mobile_plugin_async::<Recognized>(
                "recognize",
                serde_json::json!({ "groups": groups }),
            )
            .await
            .map(|r| r.results)
            .map_err(|e| e.to_string())
    }
    #[cfg(not(any(windows, target_os = "linux", target_os = "android")))]
    {
        let _ = groups;
        Err("handwriting can't be read on this device".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(w: &[&[&str]]) -> Vec<Vec<String>> {
        w.iter()
            .map(|g| g.iter().map(|s| s.to_string()).collect())
            .collect()
    }

    #[test]
    fn best_line_comes_first_then_one_word_swaps() {
        let got = combine_word_candidates(
            &words(&[&["moon", "noon"], &["flawer", "flower", "flower"], &["tea"]]),
            12,
        );
        assert_eq!(
            got,
            vec!["moon flawer tea", "noon flawer tea", "moon flower tea"]
        );
    }

    #[test]
    fn guesses_are_capped_and_blank_words_skipped() {
        let got = combine_word_candidates(
            &words(&[&["a", "b", "c", "d"], &["  "], &["x", "y", "z"]]),
            3,
        );
        assert_eq!(got, vec!["a x", "b x", "a y"]);
        assert!(combine_word_candidates(&words(&[&[" "]]), 5).is_empty());
        assert!(combine_word_candidates(&[], 5).is_empty());
    }

    #[test]
    fn a_reader_that_stops_goes_on_with_the_lines_that_are_left() {
        let groups: InkGroups = (0..5).map(|i| vec![vec![i as f32, 0.0]]).collect();
        let mut starts = Vec::new();
        // Stops after two lines each time, and always at line 3.
        let got = read_all(&groups, |left, done| {
            starts.push(left.len());
            for g in left.iter().take(2) {
                if g[0][0] == 3.0 {
                    break;
                }
                done.push(vec![g[0][0].to_string()]);
            }
            Ok(())
        });
        assert_eq!(got.unwrap(), words(&[&["0"], &["1"], &["2"], &[], &["4"]]));
        assert_eq!(starts, [5, 3, 2, 2, 1]);
        assert!(read_all(&groups, |_, _| Err("can't start".into())).is_err());
    }

    #[test]
    fn oversized_or_broken_requests_are_refused() {
        assert!(check_groups(&vec![vec![vec![1.0, 2.0]]; MAX_GROUPS]).is_ok());
        assert!(check_groups(&vec![vec![vec![1.0, 2.0]]; MAX_GROUPS + 1]).is_err());
        assert!(check_groups(&vec![vec![vec![f32::NAN, 2.0]]]).is_err());
        assert!(check_groups(&vec![vec![vec![0.0; MAX_POINTS * 2 + 2]]]).is_err());
    }

    #[test]
    fn status_matches_the_web_layer_shape() {
        let json = serde_json::to_value(InkStatus::unavailable("unsupported")).unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "available": false, "reason": "unsupported" })
        );
        let android: InkStatus = serde_json::from_value(serde_json::json!({
            "available": false, "needsDownload": true, "downloadSize": "40 MB", "languages": ["en-US", "fil"]
        }))
        .unwrap();
        assert!(android.needs_download);
        assert_eq!(android.download_size.as_deref(), Some("40 MB"));
    }
}
