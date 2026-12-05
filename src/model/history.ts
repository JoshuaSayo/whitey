import type { Item } from "./types";

/**
 * Snapshot-based undo history. Because items are immutable, a snapshot is just an
 * array of references, so storing "before" and "after" arrays is cheap and makes
 * every operation (draw, erase, move, group, reorder, restore) undoable the same way.
 */
export interface HistoryEntry {
  label: string;
  before: readonly Item[];
  after: readonly Item[];
  selectionBefore: readonly string[];
  selectionAfter: readonly string[];
}

export class History {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  constructor(private readonly limit = 200) {}

  push(entry: HistoryEntry): void {
    if (entry.before === entry.after) return;
    this.undoStack.push(entry);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(): HistoryEntry | undefined {
    const e = this.undoStack.pop();
    if (e) this.redoStack.push(e);
    return e;
  }

  redo(): HistoryEntry | undefined {
    const e = this.redoStack.pop();
    if (e) this.undoStack.push(e);
    return e;
  }

  /** The step Undo would take back next. */
  peek(): HistoryEntry | undefined {
    return this.undoStack[this.undoStack.length - 1];
  }

  /** Forget the last step without offering it to Redo. */
  dropLast(): HistoryEntry | undefined {
    return this.undoStack.pop();
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
