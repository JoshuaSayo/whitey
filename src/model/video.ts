export const ratios = { landscape: [1280, 720], square: [960, 960], portrait: [720, 1280] };
export type Ratio = keyof typeof ratios;
export const resolutions = [720, 1080, 1440, 2160] as const;
export type Resolution = typeof resolutions[number];

export const videoLimit = 96 * 1024 * 1024;

// The compact square preset keeps its original 960 × 960 pixel count.
// Scale the other layouts from the short side, including vertical UHD.
export function videoProfile(ratio: Ratio, resolution: Resolution, durationMs: number) {
  const short = resolution;
  const long = short * 16 / 9;
  const square = resolution === 720 ? 960 : short;
  const [width, height] = ratio === "square" ? [square, square] :
    ratio === "portrait" ? [short, long] : [long, short];
  const target = { 720: 3_200_000, 1080: 6_000_000, 1440: 10_000_000, 2160: 22_000_000 }[resolution];
  // Leave headroom for variable bitrate and the container on longer clips.
  // Avoid reducing a full replay to an unreadably low bitrate.
  const budget = Math.floor(80 * 1024 * 1024 * 8000 / Math.max(1, durationMs));
  const bitrate = Math.min(target, Math.max(3_200_000, budget));
  return { width, height, bitrate, frameRate: 24 };
}
