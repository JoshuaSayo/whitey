import { describe, it, expect } from "vitest";
import { Editor } from "./editor";
import { Recording } from "./recording";
import { parseTape, Timeline } from "../model/replay";
import type { StrokeItem } from "../model/types";
import type { Platform } from "../platform/platform";

function setup() {
  const ed = new Editor();
  const saved = new Map<string, string>();
  const messages: string[] = [];
  const io = {
    loadReplay: async (id: string) => saved.get(id) ?? null,
    saveReplay: async (id: string, data: string | null) => {
      if (data === null) saved.delete(id);
      else saved.set(id, data);
    },
  };
  const rec = new Recording(ed, io as Platform, msg => { if (msg) messages.push(msg); });
  return { ed, saved, messages, io, rec };
}
const ink: StrokeItem = { id:"a", type:"stroke", width:4, points:[0,0,.5,120,65,.5], color:"#2f659b", pressure:false };

describe("recording lifecycle", () => {
  it("keeps only complete gestures and omits hidden input", async () => {
    const { ed, saved, rec } = setup();
    ed.commit([{ ...ink, hidden:true }], "Hide");
    await rec.open("main");
    rec.start();
    ed.beginTransient();
    ed.updateTransient([ink]);
    ed.cancelTransient();
    ed.commit([ink],"Show");
    ed.beginTransient();
    ed.updateTransient([{ ...ink, color:"#333333" }]);
    ed.updateTransient([{ ...ink, color:"#000000" }]);
    ed.endTransient("Recolor");
    rec.pause();
    await rec.flush();
    const t = parseTape(saved.get("main")!);
    expect(t.frames.map(f => f.put.length)).toEqual([0,1,1]);
    expect(new Timeline(t).at(Infinity)).toEqual(ed.items);
    expect(saved.get("main")).not.toContain("#333333");
  });

  it("pauses on storage error, keeps unsaved frames and retries before another board", async () => {
    const { ed, saved, io, rec, messages } = setup();
    await rec.open("main");
    const write = io.saveReplay;
    io.saveReplay = async () => { throw Error("full"); };
    rec.start();
    ed.commit([ink],"Draw");
    await rec.flush();
    expect(rec.running).toBe(false);
    expect(messages.at(-1)).toContain("Could not save");
    await expect(rec.open("b123")).rejects.toThrow();
    expect(new Timeline(rec.tape).at(Infinity)).toEqual([ink]);
    io.saveReplay = write;
    await rec.open("b123");
    expect(new Timeline(parseTape(saved.get("main")!)).at(Infinity)).toEqual([ink]);
    expect(rec.tape.frames).toEqual([]);
    expect(saved.has("b123")).toBe(false);
  });

  it("serializes pending writes before clearing without modifying history", async () => {
    const { ed, saved, rec } = setup();
    await rec.open("main");
    rec.start();
    ed.commit([ink],"Draw");
    const writes = rec.flush();
    ed.commit([],"Erase");
    await rec.clear();
    await writes;
    expect(saved.size).toBe(0);
    expect(rec.running).toBe(false);
    ed.undo();
    expect(ed.items).toEqual([ink]);
  });
});
