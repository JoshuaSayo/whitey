import type { BoardLook, Item, Spot, View } from "./types";

type Change<T> = { before: T; after: T };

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
  /** The board around the items: its paper and Spots, and the view when a backup is restored. */
  restore?: {
    view?: Change<View>;
    look?: Change<BoardLook>;
    spots?: Change<readonly Spot[]>;
  };
}

/** Undo and Redo steps of one board, kept while she works in another tab. */
export interface HistoryState {
  undo: readonly HistoryEntry[];
  redo: readonly HistoryEntry[];
}

/**
 * The same steps with fresh copies of their items. Paths, brush stamps, layouts and
 * sizes are remembered per item object, so steps kept for later would hold on to all
 * of them. Items and lists that steps share stay shared, and so do their points.
 */
export function withoutCaches(state: HistoryState): HistoryState {
  const items = new Map<Item, Item>();
  const lists = new Map<readonly Item[], readonly Item[]>();
  const item = (it: Item) => {
    let copy = items.get(it);
    if (!copy) items.set(it, (copy = { ...it }));
    return copy;
  };
  const list = (from: readonly Item[]) => {
    let copy = lists.get(from);
    if (!copy) lists.set(from, (copy = from.map(item)));
    return copy;
  };
  const entry = (e: HistoryEntry): HistoryEntry => ({ ...e, before: list(e.before), after: list(e.after) });
  return { undo: state.undo.map(entry), redo: state.redo.map(entry) };
}

export class History {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  constructor(private readonly limit = 200) {}

  push(entry: HistoryEntry): void {
    if (entry.before === entry.after && !entry.restore) return;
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

  peekRedo(): HistoryEntry | undefined {
    return this.redoStack[this.redoStack.length - 1];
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
  /** The steps as they are now (entries are immutable, so this is cheap). */
  save(): HistoryState {
    return { undo: [...this.undoStack], redo: [...this.redoStack] };
  }
  /** Bring back steps from `save()`, e.g. when she returns to a tab. */
  restore(state: HistoryState): void {
    this.undoStack = state.undo.slice(-this.limit);
    this.redoStack = [...state.redo];
  }
}
