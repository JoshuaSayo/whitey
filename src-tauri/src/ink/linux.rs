//! Linux: no desktop has a handwriting recognizer built in, so Whitey carries its own.
//! Each line is drawn as a small picture and read by PaddleOCR's text line reader
//! (PP-OCRv6 small, cut down to Latin letters; see models/README.md). It runs on the
//! CPU inside the app: nothing is downloaded and nothing leaves the computer.

use super::{InkStatus, MAX_LINE_CANDIDATES};
use rten::{Model, ModelOptions, RunOptions, ThreadPool};
use rten_tensor::prelude::*;
use rten_tensor::NdTensor;
use std::collections::HashMap;
use std::sync::{Arc, OnceLock};

static MODEL: &[u8] = include_bytes!("../../models/handwriting.onnx");
/// The letter for each of the model's outputs after the first, which means "no letter".
static LETTERS: &str = include_str!("../../models/handwriting.txt");

/// Picture height the model was trained on.
const HEIGHT: usize = 48;
const MARGIN: f32 = 3.0;
const PEN_RADIUS: f32 = 1.0;
/// Longer lines are squeezed to this width, which also bounds time and memory.
const MAX_WIDTH: usize = 1600;
/// Lines arrive with letters about 60 high (see inkStrokesForRecognizer). Flatter
/// marks, like a dash, keep their size instead of being blown up to fill the picture.
const MIN_LINE_HEIGHT: f32 = 60.0;
/// Fitting in a big question mark or a long tail on a g shrinks the other letters until
/// they can't be read. A taller line is also read with those parts cut off here.
const MAX_LINE_HEIGHT: f32 = 130.0;
/// Less sure than this, a line is also read with its letters pushed closer together,
/// which helps with wide writing.
const SURE: f32 = 0.9;
const SQUEEZE: f32 = 0.75;
/// Below this average certainty the marks are most likely a drawing.
const MIN_CONFIDENCE: f32 = 0.6;
/// Partial readings kept while decoding.
const BEAM: usize = 24;
/// Letters less likely than this are not considered at a position.
const MIN_LETTER: f32 = 0.002;
/// A guess this many times less likely than the best one is dropped.
const MAX_ODDS: f32 = 1000.0;

struct Reader {
    model: Model,
    letters: Vec<char>,
    threads: Arc<ThreadPool>,
}

fn reader() -> Result<&'static Reader, String> {
    static READER: OnceLock<Result<Reader, String>> = OnceLock::new();
    READER
        .get_or_init(|| {
            let model = ModelOptions::with_all_ops()
                .prepack_weights(true)
                .load_static_slice(MODEL)
                .map_err(|e| e.to_string())?;
            // Reading happens in the background: leave the other cores to drawing.
            let threads = Arc::new(ThreadPool::with_num_threads(2));
            Ok(Reader {
                model,
                letters: LETTERS.chars().collect(),
                threads,
            })
        })
        .as_ref()
        .map_err(Clone::clone)
}

pub fn status() -> InkStatus {
    match reader() {
        Ok(_) => InkStatus::ready(vec!["English".into(), "Filipino".into()]),
        Err(e) => {
            eprintln!("handwriting reader: {e}");
            InkStatus::unavailable("error")
        }
    }
}

pub fn recognize(groups: &[Vec<Vec<f32>>]) -> Result<Vec<Vec<String>>, String> {
    let reader = reader()?;
    groups.iter().map(|line| read_line(reader, line)).collect()
}

fn read_line(reader: &Reader, strokes: &[Vec<f32>]) -> Result<Vec<String>, String> {
    let strokes = level(strokes);
    let mut readings = vec![read_picture(reader, &strokes, f32::MAX, 1.0)?];
    let (_, (top, bottom)) = bounds(&strokes);
    if bottom - top > MAX_LINE_HEIGHT {
        readings.push(read_picture(reader, &strokes, MAX_LINE_HEIGHT, 1.0)?);
    }
    if readings.iter().all(|r| r.0 < SURE) {
        readings.push(read_picture(reader, &strokes, MAX_LINE_HEIGHT, SQUEEZE)?);
    }
    readings.retain(|r| r.0 >= MIN_CONFIDENCE);
    readings.sort_by(|a, b| b.0.total_cmp(&a.0));
    Ok(take_turns(readings.into_iter().map(|r| r.1).collect()))
}

/// Mix lists of guesses: every list's best guess, then every second guess, and so on.
fn take_turns(lists: Vec<Vec<String>>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for rank in 0..MAX_LINE_CANDIDATES {
        for guess in lists.iter().filter_map(|l| l.get(rank)) {
            if out.len() < MAX_LINE_CANDIDATES && !out.contains(guess) {
                out.push(guess.clone());
            }
        }
    }
    out
}

/// Draw the line and read it: how sure the reader is, and its guesses.
fn read_picture(
    reader: &Reader,
    strokes: &[Vec<f32>],
    max_height: f32,
    stretch: f32,
) -> Result<(f32, Vec<String>), String> {
    let Some((width, pixels)) = draw_line(strokes, max_height, stretch) else {
        return Ok((0.0, Vec::new()));
    };
    // Three identical color channels, white paper as 1 and ink as -1.
    let input = NdTensor::from_fn([1, 3, HEIGHT, width], |[_, _, y, x]| {
        1.0 - 2.0 * pixels[y * width + x]
    });
    let mut options = RunOptions::default();
    options.thread_pool = Some(reader.threads.clone());
    let output: NdTensor<f32, 3> = reader
        .model
        .run_one(input.view().into(), Some(options))
        .map_err(|e| e.to_string())?
        .try_into()
        .map_err(|_| "unexpected answer from the handwriting reader".to_string())?;
    let [_, steps, classes] = output.shape();
    if classes != reader.letters.len() + 1 {
        return Err("the handwriting reader and its letters don't match".into());
    }
    let odds: Vec<Vec<f32>> = (0..steps)
        .map(|t| (0..classes).map(|c| output[[0, t, c]]).collect())
        .collect();
    Ok((
        confidence(&odds),
        decode(&odds, &reader.letters, MAX_LINE_CANDIDATES),
    ))
}

/// Left, right and top, bottom of the strokes.
fn bounds(strokes: &[Vec<f32>]) -> ((f32, f32), (f32, f32)) {
    let mut x = (f32::MAX, f32::MIN);
    let mut y = (f32::MAX, f32::MIN);
    for p in strokes.iter().flat_map(|s| s.chunks_exact(2)) {
        x = (x.0.min(p[0]), x.1.max(p[0]));
        y = (y.0.min(p[1]), y.1.max(p[1]));
    }
    (x, y)
}

/// The middle of a stroke's box.
fn middle(stroke: &Vec<f32>) -> Option<(f32, f32)> {
    let (x, y) = bounds(std::slice::from_ref(stroke));
    (stroke.len() >= 2).then_some(((x.0 + x.1) / 2.0, (y.0 + y.1) / 2.0))
}

fn median(values: impl IntoIterator<Item = f32>) -> f32 {
    let mut values: Vec<f32> = values.into_iter().collect();
    values.sort_by(f32::total_cmp);
    values.get(values.len() / 2).copied().unwrap_or(0.0)
}

/// Straighten a line written uphill or downhill. The slope is the middle one of those
/// between strokes that are far apart, so tails and dots hardly change it.
fn level(strokes: &[Vec<f32>]) -> Vec<Vec<f32>> {
    let middles: Vec<(f32, f32)> = strokes.iter().filter_map(middle).collect();
    let mut slopes = Vec::new();
    for (i, a) in middles.iter().enumerate() {
        for b in &middles[i + 1..] {
            if (b.0 - a.0).abs() > 3.0 * MIN_LINE_HEIGHT {
                slopes.push((b.1 - a.1) / (b.0 - a.0));
            }
        }
    }
    let slope = if slopes.len() < 3 {
        0.0
    } else {
        median(slopes).clamp(-0.5, 0.5)
    };
    strokes
        .iter()
        .map(|s| {
            s.chunks_exact(2)
                .flat_map(|p| [p[0], p[1] - slope * p[0]])
                .collect()
        })
        .collect()
}

/// Draw the strokes as a line of dark ink, `HEIGHT` pixels tall, with its width
/// multiplied by `stretch` and anything past `max_height` cut off. Returns the width and how much ink covers each pixel
/// (0 to 1), or None when there is nothing to draw.
fn draw_line(strokes: &[Vec<f32>], max_height: f32, stretch: f32) -> Option<(usize, Vec<f32>)> {
    if strokes.iter().all(|s| s.len() < 2) {
        return None;
    }
    let ((min_x, max_x), (mut min_y, mut max_y)) = bounds(strokes);
    if max_y - min_y > max_height {
        let middle = median(strokes.iter().filter_map(middle).map(|m| m.1));
        min_y = min_y.max(middle - max_height / 2.0);
        max_y = max_y.min(middle + max_height / 2.0);
    }
    let room = HEIGHT as f32 - 2.0 * MARGIN;
    let ky = room / (max_y - min_y).max(MIN_LINE_HEIGHT);
    let kx = (ky * stretch).min((MAX_WIDTH as f32 - 2.0 * MARGIN) / (max_x - min_x).max(1.0));
    let width = (((max_x - min_x) * kx + 2.0 * MARGIN).ceil() as usize).clamp(HEIGHT, MAX_WIDTH);
    let top = (HEIGHT as f32 - (max_y - min_y) * ky) / 2.0;
    let place = |p: &[f32]| ((p[0] - min_x) * kx + MARGIN, (p[1] - min_y) * ky + top);

    let mut pixels = vec![0.0f32; width * HEIGHT];
    for stroke in strokes {
        let path: Vec<(f32, f32)> = stroke.chunks_exact(2).map(place).collect();
        if let [only] = path[..] {
            draw_segment(&mut pixels, width, only, only);
        }
        for ends in path.windows(2) {
            draw_segment(&mut pixels, width, ends[0], ends[1]);
        }
    }
    Some((width, pixels))
}

/// Cover the pixels within the pen's radius of the segment, with a soft edge.
fn draw_segment(pixels: &mut [f32], width: usize, a: (f32, f32), b: (f32, f32)) {
    let reach = PEN_RADIUS + 1.0;
    let from = |v: f32| (v - reach).floor().max(0.0) as usize;
    let to = |v: f32, end: usize| ((v + reach).ceil().max(0.0) as usize).min(end);
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let length2 = (dx * dx + dy * dy).max(1e-6);
    for y in from(a.1.min(b.1))..to(a.1.max(b.1), HEIGHT) {
        for x in from(a.0.min(b.0))..to(a.0.max(b.0), width) {
            let (px, py) = (x as f32 + 0.5 - a.0, y as f32 + 0.5 - a.1);
            let t = ((px * dx + py * dy) / length2).clamp(0.0, 1.0);
            let distance = (px - t * dx).hypot(py - t * dy);
            let ink = (PEN_RADIUS + 0.5 - distance).clamp(0.0, 1.0);
            let pixel = &mut pixels[y * width + x];
            *pixel = pixel.max(ink);
        }
    }
}

/// How sure the reader is of the letters it saw, on average (0 when it saw none).
fn confidence(odds: &[Vec<f32>]) -> f32 {
    let mut sum = 0.0;
    let mut count = 0;
    let mut last = 0;
    for step in odds {
        let (best, p) =
            step.iter()
                .copied()
                .enumerate()
                .fold((0, 0.0), |m, x| if x.1 > m.1 { x } else { m });
        if best != 0 && best != last {
            sum += p;
            count += 1;
        }
        last = best;
    }
    if count == 0 {
        0.0
    } else {
        sum / count as f32
    }
}

/// Turn the letter odds at each position into whole-line guesses, most likely first.
/// The model repeats a letter while the pen is on it and puts "no letter" (class 0)
/// between letters, so many paths spell the same text: a beam search adds them up.
fn decode(odds: &[Vec<f32>], letters: &[char], max: usize) -> Vec<String> {
    // Text so far (as classes) -> odds that its last position was "no letter" / its last letter.
    let mut beam: Vec<(Vec<usize>, [f32; 2])> = vec![(Vec::new(), [1.0, 0.0])];
    for step in odds {
        let mut next: HashMap<Vec<usize>, [f32; 2]> = HashMap::new();
        for (text, [blank, letter]) in &beam {
            let stay = next.entry(text.clone()).or_default();
            stay[0] += (blank + letter) * step[0];
            if let Some(&last) = text.last() {
                stay[1] += letter * step[last];
            }
            for (c, &p) in step.iter().enumerate().skip(1) {
                if p < MIN_LETTER {
                    continue;
                }
                // The same letter twice needs a gap in between.
                let before = if text.last() == Some(&c) {
                    *blank
                } else {
                    blank + letter
                };
                let mut longer = text.clone();
                longer.push(c);
                next.entry(longer).or_default()[1] += before * p;
            }
        }
        beam = next.into_iter().collect();
        beam.sort_by(|a, b| {
            let (pa, pb) = (a.1[0] + a.1[1], b.1[0] + b.1[1]);
            pb.total_cmp(&pa).then_with(|| a.0.cmp(&b.0))
        });
        beam.truncate(BEAM);
        // Rescale so long lines don't run out of precision.
        let best = beam[0].1[0] + beam[0].1[1];
        if best > 0.0 {
            for (_, p) in &mut beam {
                p[0] /= best;
                p[1] /= best;
            }
        }
    }
    let mut out: Vec<String> = Vec::new();
    for (text, [blank, letter]) in beam {
        if (blank + letter) * MAX_ODDS < 1.0 {
            break;
        }
        let line: String = text.iter().map(|&c| letters[c - 1]).collect();
        let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if !line.is_empty() && !out.contains(&line) {
            out.push(line);
            if out.len() >= max {
                break;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Sample {
        text: String,
        strokes: Vec<Vec<f32>>,
    }

    fn samples() -> Vec<Sample> {
        serde_json::from_str(include_str!("../../models/sample.json")).unwrap()
    }

    #[test]
    fn a_big_question_mark_does_not_hide_the_words() {
        for sample in samples() {
            let mut line = sample.strokes;
            let ((_, right), (top, _)) = bounds(&line);
            let x = right + 40.0;
            // A tall hook with a dot, about four letters high.
            line.push(vec![
                x,
                top - 90.0,
                x + 45.0,
                top - 130.0,
                x + 80.0,
                top - 80.0,
                x + 25.0,
                top + 40.0,
            ]);
            line.push(vec![x + 25.0, top + 90.0, x + 26.0, top + 91.0]);
            let guesses = recognize(&[line]).unwrap().remove(0);
            assert!(
                guesses.iter().any(|g| g.starts_with(&sample.text)),
                "{}: {guesses:?}",
                sample.text
            );
        }
    }

    #[test]
    fn reads_lines_written_uphill() {
        for sample in samples() {
            let line = sample
                .strokes
                .iter()
                .map(|s| {
                    s.chunks(2)
                        .flat_map(|p| [p[0], p[1] - 0.2 * p[0]])
                        .collect()
                })
                .collect();
            let guesses = recognize(&[line]).unwrap().remove(0);
            assert!(
                guesses.contains(&sample.text),
                "{}: {guesses:?}",
                sample.text
            );
        }
    }

    #[test]
    fn guesses_from_several_readings_take_turns() {
        let list = |l: &[&str]| l.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let mixed = take_turns(vec![list(&["a", "b", "c"]), list(&["b", "d"]), vec![]]);
        assert_eq!(mixed, ["a", "b", "d", "c"]);
        let many: Vec<String> = (0..20).map(|i| i.to_string()).collect();
        assert_eq!(take_turns(vec![many]).len(), MAX_LINE_CANDIDATES);
    }

    #[test]
    fn reads_english_and_filipino_lines() {
        assert_eq!(status().languages, ["English", "Filipino"]);
        let samples = samples();
        let lines: Vec<_> = samples.iter().map(|s| s.strokes.clone()).collect();
        let guesses = recognize(&lines).unwrap();
        for (sample, guesses) in samples.iter().zip(guesses) {
            assert_eq!(guesses.first(), Some(&sample.text), "{guesses:?}");
            assert!(guesses.len() <= MAX_LINE_CANDIDATES);
        }
    }

    #[test]
    fn marks_that_are_not_writing_give_no_words() {
        let zigzag = (0..60)
            .flat_map(|i| [i as f32 * 9.0, if i % 2 == 0 { 0.0 } else { 90.0 }])
            .collect();
        let lines = vec![vec![], vec![vec![]], vec![vec![5.0, 5.0]], vec![zigzag]];
        let guesses = recognize(&lines).unwrap();
        assert_eq!(guesses.len(), lines.len());
        assert!(guesses[..3].iter().all(Vec::is_empty), "{guesses:?}");
        // A tight zigzag may look like a row of w's, never like a real word.
        let like_w = |g: &String| g.chars().all(|c| "wm… ".contains(c));
        assert!(guesses[3].iter().all(like_w), "{guesses:?}");
    }

    #[test]
    fn huge_lines_stay_within_the_size_limit() {
        let (width, pixels) = draw_line(&[vec![0.0, 0.0, 1e9, 40.0]], f32::MAX, 1.0).unwrap();
        assert_eq!((width, pixels.len()), (MAX_WIDTH, MAX_WIDTH * HEIGHT));
        assert!(pixels.iter().any(|&p| p > 0.9));
    }

    #[test]
    fn decoding_joins_repeats_and_keeps_the_runner_up() {
        let letters = ['a', 'b'];
        // a, a, gap, a, then "b" or nothing.
        let odds = [
            vec![0.0, 1.0, 0.0],
            vec![0.0, 1.0, 0.0],
            vec![1.0, 0.0, 0.0],
            vec![0.0, 1.0, 0.0],
            vec![0.3, 0.0, 0.7],
        ];
        assert_eq!(decode(&odds, &letters, 5), ["aab", "aa"]);
        assert_eq!(decode(&odds, &letters, 1), ["aab"]);
        assert!(confidence(&odds) > 0.8);
        assert_eq!(confidence(&[vec![1.0, 0.0, 0.0]]), 0.0);
    }
}
