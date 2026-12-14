import { describe, expect, it } from "vitest";
import { resolutions, videoLimit, videoProfile } from "./video";

describe("time-lapse video presets", () => {
  it.each([[720, 1280, 960], [1080, 1920, 1080], [1440, 2560, 1440], [2160, 3840, 2160]] as const)(
    "renders %ip at native canvas size in all three layouts", (size, wide, square) => {
      expect(videoProfile("landscape", size, 15000)).toMatchObject({ width: wide, height: size });
      expect(videoProfile("portrait", size, 15000)).toMatchObject({ width: size, height: wide });
      expect(videoProfile("square", size, 15000)).toMatchObject({ width: square, height: square });
    });
  it("reserves room for the container at 60 seconds and gives short UHD clips more detail", () => {
    for (const size of resolutions) {
      const profile = videoProfile("landscape", size, 60000);
      expect(profile.bitrate * 60 / 8).toBeLessThan(videoLimit);
    }
    const rate = (ms: number) => videoProfile("portrait", 2160, ms).bitrate;
    expect(rate(15000)).toBeGreaterThan(rate(60000));
    expect(rate(3600000)).toBeGreaterThanOrEqual(3_200_000);
  });
});
