//! Windows: the handwriting recognizer built into Windows (Windows Ink). It runs on
//! the PC with no internet, and comes with the Windows language's "Handwriting"
//! feature (Settings > Time & language > Language & region > Language options).

use super::{combine_word_candidates, InkStatus, MAX_LINE_CANDIDATES};
use windows::core::Result;
use windows::Foundation::Point;
use windows::UI::Input::Inking::{
    InkRecognitionTarget, InkRecognizerContainer, InkStrokeBuilder, InkStrokeContainer,
};
use windows_collections::IIterable;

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
    let results = container
        .RecognizeAsync(&ink, InkRecognitionTarget::All)?
        .join()?;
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
    pick_recognizer(&container).map_err(|e| e.to_string())?;
    let builder = InkStrokeBuilder::new().map_err(|e| e.to_string())?;
    // A line that can't be read (a doodle the recognizer rejects) just has no guesses.
    Ok(groups
        .iter()
        .map(|g| recognize_line(&container, &builder, g).unwrap_or_default())
        .collect())
}
