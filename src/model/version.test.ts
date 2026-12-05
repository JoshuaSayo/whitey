import { describe, expect, it } from "vitest";
import { androidApkUrl, isNewerVersion, parseVersion } from "./version";

describe("versions", () => {
  it("reads plain versions, with or without a v", () => {
    expect(parseVersion("0.1.9")).toEqual([0, 1, 9]);
    expect(parseVersion("v1.20.3")).toEqual([1, 20, 3]);
    expect(parseVersion("0.1.9-dev")).toBeNull();
    expect(parseVersion("")).toBeNull();
  });

  it("compares part by part, as numbers", () => {
    expect(isNewerVersion("0.1.10", "0.1.9")).toBe(true);
    expect(isNewerVersion("0.2.0", "0.1.99")).toBe(true);
    expect(isNewerVersion("1.0.0", "0.9.9")).toBe(true);
    expect(isNewerVersion("0.1.9", "0.1.9")).toBe(false);
    expect(isNewerVersion("0.1.8", "0.1.9")).toBe(false);
    // never offers an "update" it can't read
    expect(isNewerVersion("garbage", "0.1.9")).toBe(false);
    expect(isNewerVersion("0.2.0", "dev")).toBe(false);
  });

  it("points at the APK the release workflow attaches", () => {
    expect(androidApkUrl("0.1.9")).toBe("https://github.com/JoshuaSayo/whitey/releases/download/v0.1.9/Whitey_0.1.9_android.apk");
  });
});
