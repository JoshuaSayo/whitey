import { describe, expect, it } from "vitest";
import { packExtras, parseExtras, type StuffEntry } from "./archive-extras";
import { packSizes, packsIn, pictureName, planPack } from "./packs";
import { serializeClip } from "./paste";

const files = (...paths: string[]) => paths.map((path) => ({ path }));
const shape = (p: ReturnType<typeof planPack<{ path: string }>>) => p.groups.map((g) => [g.name, ...g.files.map((f) => f.path.split("/").at(-1))]);
const entry = (id: string, more: Partial<StuffEntry> = {}): StuffEntry => ({ id, name: id, folder: "", favorite: false, clip: serializeClip([{ type: "image", id: "i", x: 0, y: 0, w: 10, h: 10, src: "0123456789abcdef.png" }]), ...more });

describe("packs from a folder or ZIP", () => {
  it("names the pack after the folder around it and makes groups of the rest", () => {
    const plan = planPack(files("Poses/arms/", "Poses/arms/arm 10.png", "Poses/arms/arm 2.png", "Poses/legs/long/a.svg", "Poses/cover.JPG", "Poses/readme.txt"), "download-3");
    expect(plan.name).toBe("Poses");
    expect(shape(plan)).toEqual([["", "cover.JPG"], ["arms", "arm 2.png", "arm 10.png"], ["legs / long", "a.svg"]]);
    expect(plan.others).toBe(1);
  });
  it("takes its name from the ZIP when there is no such folder, and looks through several", () => {
    expect(planPack(files("a.png", "b/c.png"), "cat stickers").name).toBe("cat stickers");
    expect(shape(planPack(files("Set/PNG/hats/a.png", "Set/PNG/bags/b.png"), "x"))).toEqual([["bags", "b.png"], ["hats", "a.png"]]);
    expect(shape(planPack(files("Set/PNG/a.png"), "x"))).toEqual([["", "a.png"]]);
    expect(planPack(files("a.png"), "").name).toBe("My pack");
  });
  it("leaves out what computers add, and never follows a path out of the pack", () => {
    const plan = planPack(files("__MACOSX/P/._a.png", "P/.DS_Store", "P/Thumbs.db", "P/.hidden/x.png", "P\\sub\\a.png", "../../P/etc/b.png"), "x");
    expect(plan.others).toBe(0);
    expect(plan.groups.map((g) => g.name)).toEqual(["etc", "sub"]);
    expect(planPack(files("song.mp3", "constructor", "x.constructor"), "x")).toMatchObject({ groups: [], others: 3 });
  });
  it("reads a name from the file's", () => {
    expect(pictureName("P/arms/left_arm-02.final.png")).toBe("left arm 02.final");
    expect(pictureName("P/___.png")).toBe("Picture");
  });
  it("keeps the sizes of parts that belong together", () => {
    const [body, arm, dot] = packSizes([{ w: 500, h: 2000 }, { w: 400, h: 100 }, { w: 30, h: 10 }]);
    expect(body).toEqual({ w: 120, h: 480 });
    expect(arm.w / body.w).toBeCloseTo(0.8);
    expect(dot.w).toBe(24);
    expect(packSizes([{ w: 64, h: 32 }])).toEqual([{ w: 64, h: 32 }]);
  });
  it("finds the packs among other saved things, and a backup keeps them", () => {
    const list = [entry("mine", { folder: "Poses" }), entry("b10", { folder: "Poses", group: "" }), entry("b2", { folder: "Poses", group: "" }), entry("z", { folder: "Art", group: "x", hidden: true })];
    const packs = packsIn(list);
    expect(packs.map((p) => [p.name, p.hidden, p.entries.map((e) => e.id)])).toEqual([["Art", true, ["z"]], ["Poses", false, ["b2", "b10"]]]);
    expect(parseExtras(packExtras({ stuff: list, scripts: {}, settings: {} }))!.stuff).toEqual(list);
  });
});
