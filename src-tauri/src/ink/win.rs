//! Windows: the handwriting recognizer built into Windows (Windows Ink). It runs on
//! the PC with no internet, and comes with the Windows language's "Handwriting"
//! feature (Settings > Time & language > Language & region > Language options).

use super::{combine_word_candidates, read_all, InkGroups, InkStatus, MAX_LINE_CANDIDATES};
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use windows::core::Result;
use windows::Foundation::Point;
use windows::UI::Input::Inking::{
    InkRecognitionTarget, InkRecognizerContainer, InkStrokeBuilder, InkStrokeContainer,
};
use windows_collections::IIterable;

/// The app starts itself with this to read lines in a process of its own.
pub const READER: &str = "--read-handwriting";
/// Start the reader without a console window.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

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
    // Windows says a line is read while its own threads are still finishing with it, and letting go of
    // the objects then crashed inside InkObjCore.dll. They are left for when the process ends.
    std::mem::forget((ink, reading, results.clone()));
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

/// Read the lines in another process. Windows' recognizer can crash (InkObjCore.dll, oleaut32.dll),
/// and then only that process goes, not the app with the board.
pub fn recognize(groups: &[Vec<Vec<f32>>]) -> std::result::Result<Vec<Vec<String>>, String> {
    if InkRecognizerContainer::new()
        .and_then(|c| recognizer_names(&c))
        .map_err(|e| e.to_string())?
        .is_empty()
    {
        return Err("no handwriting recognizer is installed".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    read_all(groups, |left, done| {
        let mut child = Command::new(&exe)
            .arg(READER)
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        if let Some(mut to) = child.stdin.take() {
            let lines = serde_json::to_vec(left).map_err(|e| e.to_string())?;
            // If it is gone already, there are no answers to read below.
            let _ = to.write_all(&lines);
        }
        if let Some(from) = child.stdout.take() {
            let answers = BufReader::new(from).lines().map_while(|l| l.ok());
            for line in answers.take(left.len()) {
                match serde_json::from_str(&line) {
                    Ok(guesses) => done.push(guesses),
                    Err(_) => break,
                }
            }
        }
        // It never lets go of Windows' objects by itself.
        let _ = child.kill();
        let _ = child.wait();
        Ok(())
    })
}

/// The other process: lines come in as JSON, and each goes out as one line of guesses.
pub fn read_for_app() {
    let Ok(groups) = serde_json::from_reader::<_, InkGroups>(std::io::stdin().lock()) else {
        return;
    };
    let Ok(builder) = InkStrokeBuilder::new() else {
        return;
    };
    let mut out = std::io::stdout().lock();
    for g in &groups {
        // Each line gets a container of its own: one that is still finishing the line
        // before refuses the next, and Find would never see that line.
        // A line that can't be read (a doodle the recognizer rejects) just has no guesses.
        let guesses = InkRecognizerContainer::new()
            .and_then(|c| {
                pick_recognizer(&c)?;
                let read = recognize_line(&c, &builder, g);
                std::mem::forget(c);
                read
            })
            .unwrap_or_default();
        let Ok(line) = serde_json::to_string(&guesses) else {
            return;
        };
        if writeln!(out, "{line}").and_then(|()| out.flush()).is_err() {
            return;
        }
    }
    // The app ends this process once it has every line. If the app is gone, don't stay behind.
    std::thread::sleep(std::time::Duration::from_secs(10));
}
