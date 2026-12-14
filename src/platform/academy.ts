import { academyProgress, type Progress } from "../model/academy";

// Device-local learning progress. Neither practice marks nor guides belong in a board file.
const key = "whitey.academy";

export function loadAcademy(): Progress {
  try {
    return academyProgress(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return academyProgress(null);
  }
}

export function saveAcademy(progress: Progress): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
