import { describe, expect, it } from "vitest";
import { androidApkKind, androidApkName, androidApkUrl, isNewerVersion, parseVersion } from "./version";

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
    expect(androidApkUrl("0.1.11", "32bit")).toBe(
      "https://github.com/JoshuaSayo/whitey/releases/download/v0.1.11/Whitey_0.1.11_android-32bit.apk",
    );
    expect(androidApkName("0.1.11", "64bit")).toBe("Whitey_0.1.11_android.apk");
  });

  it("picks the APK that fits the phone's CPU", () => {
    // a typical phone from the last years
    expect(androidApkKind(["arm64-v8a", "armeabi-v7a", "armeabi"])).toBe("64bit");
    // an old phone, or a cheap one with a 32-bit Android on a 64-bit chip
    expect(androidApkKind(["armeabi-v7a", "armeabi"])).toBe("32bit");
    // Intel Chromebooks run ARM apps through translation and list them after their own
    expect(androidApkKind(["x86_64", "x86", "arm64-v8a", "armeabi-v7a"])).toBe("64bit");
    expect(androidApkKind(["x86", "armeabi-v7a"])).toBe("32bit");
    // nothing known: the main APK, as before
    expect(androidApkKind([])).toBe("64bit");
  });
});
