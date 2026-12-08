/**
 * Preferences that are not tools or shortcuts: how often Whitey saves and backs up.
 * Each value has a default and is checked when read from settings.json, so an
 * old or broken value falls back instead of breaking the app. Pure: no DOM.
 */

export type AutosaveMode = "instant" | "30s" | "1m" | "5m" | "manual";

export const AUTOSAVE_CHOICES: { id: AutosaveMode; label: string; hint: string }[] = [
  { id: "instant", label: "Right away", hint: "About a second after you stop drawing" },
  { id: "30s", label: "Every 30 seconds", hint: "" },
  { id: "1m", label: "Every minute", hint: "" },
  { id: "5m", label: "Every 5 minutes", hint: "" },
  { id: "manual", label: "Only when I press Save", hint: "" },
];

export const DEFAULT_AUTOSAVE: AutosaveMode = "instant";

export const BACKUP_CHOICES = [5, 10, 30] as const;
export type BackupMinutes = (typeof BACKUP_CHOICES)[number];
export const DEFAULT_BACKUP_MINUTES: BackupMinutes = 10;

export function sanitizeAutosave(v: unknown): AutosaveMode {
  return AUTOSAVE_CHOICES.some((c) => c.id === v) ? (v as AutosaveMode) : DEFAULT_AUTOSAVE;
}

export function sanitizeBackupMinutes(v: unknown): BackupMinutes {
  return (BACKUP_CHOICES as readonly unknown[]).includes(v) ? (v as BackupMinutes) : DEFAULT_BACKUP_MINUTES;
}

/**
 * When the autosaver writes after a change: `debounceMs` after the last change,
 * but no later than `maxWaitMs` after the first unsaved one. Null means it only
 * saves when asked (Save now, closing the app, or the window being hidden).
 */
export function autosaveTiming(mode: AutosaveMode): { debounceMs: number; maxWaitMs: number } | null {
  switch (mode) {
    case "instant":
      return { debounceMs: 1000, maxWaitMs: 5000 };
    case "30s":
      return { debounceMs: 30_000, maxWaitMs: 30_000 };
    case "1m":
      return { debounceMs: 60_000, maxWaitMs: 60_000 };
    case "5m":
      return { debounceMs: 300_000, maxWaitMs: 300_000 };
    case "manual":
      return null;
  }
}
