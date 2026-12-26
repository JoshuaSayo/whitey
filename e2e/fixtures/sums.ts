/** Numbers and signs drawn by hand on a 10 by 16 grid, one list of [x, y, …] per stroke. Not from the samples Whitey reads with. */
const SIGNS: Record<string, number[][]> = {
  "0": [[6, 0, 3, 1, 1, 5, 1, 11, 3, 15, 6, 16, 9, 13, 10, 8, 9, 3, 6, 0]],
  "1": [[2, 3, 5, 0, 5, 16]],
  "2": [[1, 3, 3, 0, 7, 0, 9, 3, 8, 7, 4, 12, 0, 16, 10, 16]],
  "3": [[1, 1, 5, 0, 8, 2, 8, 5, 4, 8, 8, 9, 9, 12, 7, 15, 3, 16, 0, 14]],
  "4": [[6, 0, 0, 11, 10, 11], [7, 6, 7, 16]],
  "5": [[2, 0, 1, 7, 5, 6, 9, 8, 9, 13, 6, 16, 1, 15], [2, 0, 9, 0]],
  "6": [[8, 0, 4, 3, 1, 8, 1, 13, 4, 16, 8, 14, 9, 11, 6, 8, 2, 10]],
  "7": [[0, 0, 9, 0, 6, 7, 3, 16]],
  "8": [[8, 2, 5, 0, 2, 2, 3, 6, 7, 9, 9, 13, 5, 16, 1, 13, 3, 9, 7, 6, 8, 2]],
  "9": [[8, 3, 5, 0, 1, 3, 2, 7, 6, 8, 8, 4, 8, 3, 8, 9, 6, 16]],
  "+": [[0, 8, 8, 8], [4, 4, 4, 12]],
  "-": [[0, 8, 8, 8]],
  "×": [[0, 4, 7, 12], [7, 4, 0, 12]],
  "÷": [[0, 8, 8, 8], [4, 4, 4, 5], [4, 11, 4, 12]],
  "=": [[0, 6, 8, 6], [0, 10, 8, 10]],
  "(": [[4, -1, 1, 4, 1, 12, 4, 17]],
  ")": [[0, -1, 3, 4, 3, 12, 0, 17]],
  ".": [[0, 15, 1, 16]],
};
/** The strokes of a written sum, `k` times that size, with its top left at (x, y). */
export function writtenSum(text: string, x: number, y: number, k = 2.5): number[][] {
  const out: number[][] = [];
  for (const sign of text) {
    const paths = SIGNS[sign];
    for (const p of paths) out.push(p.map((v, i) => (i % 2 ? y + v * k : x + v * k)));
    x += (Math.max(...paths.flatMap((p) => p.filter((_v, i) => i % 2 === 0))) + 4) * k;
  }
  return out;
}
