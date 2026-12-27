// Whether what is being drawn goes on Night paper (D137). Canvas and SVG drawing both ask here, because a
// board can be drawn on the screen, in small pictures and in exports with different paper behind it.

import { CHALK, isDark } from "../model/night";

let night = false;

/** Say which paper the next items are drawn on. Anything without a paper of its own is on the board's. */
export function drawOn(paper: string): void {
  night = isDark(paper);
}

export const onNight = (): boolean => night;
/** The filled bar of a frame's name and the pill of a connector's label, with its words. */
export const labelPaper = (): string => (night ? "#2c2935" : "#fffdf8");
export const labelInk = (): string => (night ? CHALK : "#302c46");
