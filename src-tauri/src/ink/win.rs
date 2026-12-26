//! Windows: the handwriting recognizer built into Windows (Windows Ink). It runs on
//! the PC with no internet, and comes with the Windows language's "Handwriting"
//! feature (Settings > Time & language > Language & region > Language options).

use super::{combine_word_candidates, InkStatus, MAX_LINE_CANDIDATES};
use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use windows::core::{IInspectable, Interface, Result};
use windows::Foundation::Point;
use windows::UI::Input::Inking::{
    InkRecognitionTarget, InkRecognizerContainer, InkStrokeBuilder, InkStrokeContainer,
};
use windows_collections::IIterable;

/// Windows reports a line as read while its own thread is still finishing with it. Letting go
/// of the objects at that moment crashed the app inside InkObjCore.dll, so what a line used is
/// kept for this long and let go with a later line.
const KEEP: Duration = Duration::from_secs(2);
struct Used(Instant, #[allow(dead_code)] Vec<IInspectable>);
// SAFETY: these are free-threaded ("agile") Windows objects, and they are only released here.
unsafe impl Send for Used {}
static USED: Mutex<VecDeque<Used>> = Mutex::new(VecDeque::new());

fn let_go_later(objects: Vec<IInspectable>) {
    let mut used = USED.lock().unwrap_or_else(|e| e.into_inner());
    while used.front().is_some_and(|u| u.0.elapsed() > KEEP) {
        used.pop_front();
    }
    used.push_back(Used(Instant::now(), objects));
}

/// Names of the installed handwriting recognizers, e.g.
/// "Microsoft English (US) Handwriting Recognizer".
fn recognizer_names(container: &InkRecognizerContainer) -> Result<Vec<String>> {
    let list = container.GetRecognizers()?;
    let mut names = Vec::new();
    for i in 0..list.Size()? {
        names.push(list.GetAt(i)?.Name()?.to_string());
    }
    Ok(names)
}

pub fn status() -> InkStatus {
    let names = InkRecognizerContainer::new().and_then(|c| recognizer_names(&c));
    match names {
        Ok(names) if !names.is_empty() => InkStatus::ready(names),
        Ok(_) => InkStatus::unavailable("no-recognizer"),
        Err(e) => {
            eprintln!("handwriting recognizer: {e}");
            InkStatus::unavailable("error")
        }
    }
}

/// Prefer an English recognizer: Windows has none for Filipino, and English reads
/// Taglish better than, say, a Spanish one would. Names are in the Windows display
/// language, so when none says "English" the system default is kept.
fn pick_recognizer(container: &InkRecognizerContainer) -> Result<()> {
    let list = container.GetRecognizers()?;
    let mut best = None;
    let mut best_score = 0;
    for i in 0..list.Size()? {
        let r = list.GetAt(i)?;
        let name = r.Name()?.to_string();
        let score = if name.contains("English (US)") || name.contains("United States") {
            2
        } else if name.contains("English") {
            1
        } else {
            0
        };
        if score > best_score {
            best_score = score;
            best = Some(r);
        }
    }
    if let Some(r) = best {
        container.SetDefaultRecognizer(&r)?;
    }
    Ok(())
}

/// Read one line: each stroke is a flat [x0, y0, x1, y1, ...] list.
fn recognize_line(
    container: &InkRecognizerContainer,
    builder: &InkStrokeBuilder,
    strokes: &[Vec<f32>],
) -> Result<Vec<String>> {
    let ink = InkStrokeContainer::new()?;
    let mut any = false;
    for s in strokes {
        let mut points: Vec<Point> = s
            .chunks_exact(2)
            .map(|p| Point { X: p[0], Y: p[1] })
            .collect();
        match points.len() {
            0 => continue,
            // A dot: Windows wants at least two points per stroke.
            1 => {
                let p = points[0];
                points.push(Point {
                    X: p.X + 0.5,
                    Y: p.Y + 0.5,
                });
            }
            _ => {}
        }
        let iterable: IIterable<Point> = points.into();
        ink.AddStroke(&builder.CreateStroke(&iterable)?)?;
        any = true;
    }
    if !any {
        return Ok(Vec::new());
    }
    // One result per word, each with the recognizer's guesses (most likely first).
    let reading = container.RecognizeAsync(&ink, InkRecognitionTarget::All)?;
    let results = reading.join();
    let mut used = vec![container.cast()?, ink.cast()?, reading.cast()?];
    if let Ok(r) = &results {
        used.push(r.cast()?);
    }
    let_go_later(used);
    let results = results?;
    let mut words = Vec::new();
    for i in 0..results.Size()? {
        let candidates = results.GetAt(i)?.GetTextCandidates()?;
        let mut guesses = Vec::new();
        for j in 0..candidates.Size()? {
            guesses.push(candidates.GetAt(j)?.to_string());
        }
        words.push(guesses);
    }
    Ok(combine_word_candidates(&words, MAX_LINE_CANDIDATES))
}

pub fn recognize(groups: &[Vec<Vec<f32>>]) -> std::result::Result<Vec<Vec<String>>, String> {
    let container = InkRecognizerContainer::new().map_err(|e| e.to_string())?;
    if recognizer_names(&container)
        .map_err(|e| e.to_string())?
        .is_empty()
    {
        return Err("no handwriting recognizer is installed".into());
    }
    let builder = InkStrokeBuilder::new().map_err(|e| e.to_string())?;
    // A line that can't be read (a doodle the recognizer rejects) just has no guesses.
    Ok(groups
        .iter()
        .map(|g| {
            // Each line gets a container of its own: one that is still finishing the line
            // before refuses the next, and Find would never see that line.
            InkRecognizerContainer::new()
                .and_then(|c| {
                    pick_recognizer(&c)?;
                    recognize_line(&c, &builder, g)
                })
                .unwrap_or_else(|e| {
                    eprintln!("handwriting line not read: {e}");
                    Vec::new()
                })
        })
        .collect())
}
