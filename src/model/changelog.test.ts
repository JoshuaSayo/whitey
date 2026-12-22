import { describe, expect, it } from "vitest";
import { parseChangelog } from "./changelog";
import changelog from "../../CHANGELOG.md?raw";

describe("release notes", () => {
  it("keeps a Linux preview separate from the stable release", () => {
    const md = "## 0.2.0\n- Stable\n## 0.2.0-beta.1\n- Preview\n";
    expect(parseChangelog(md).map(r => r.version)).toEqual(["0.2.0", "0.2.0-beta.1"]);
  });

  it("reads each version's bullets, newest first, and skips the intro", () => {
    const md = "# Changelog\n\nIntro text.\n\n## 0.1.2\n\n- New thing\n- Fixed thing\n  that wraps\n\n## 0.1.1\n\n* Older\n\n## 0.1.0\n\nNo bullets here.\n";
    expect(parseChangelog(md)).toEqual([
      { version: "0.1.2", items: ["New thing", "Fixed thing that wraps"] },
      { version: "0.1.1", items: ["Older"] },
    ]);
  });

  it("can stop after a few versions", () => {
    const md = "## 1.0.0\n- a\n## 0.9.0\n- b\n## 0.8.0\n- c\n";
    expect(parseChangelog(md, 2).map((r) => r.version)).toEqual(["1.0.0", "0.9.0"]);
  });

  it("the real changelog has notes for this version first", async () => {
    const pkg = await import("../../package.json");
    const notes = parseChangelog(changelog);
    expect(notes[0].version).toBe(pkg.version);
    expect(notes[0].items.length).toBeGreaterThan(0);
    // Previously installed versions display these bullets as plain text.
    expect(notes[0].items.join("\n")).not.toContain("**");
    expect(notes.length).toBeGreaterThan(10);
  });
});
