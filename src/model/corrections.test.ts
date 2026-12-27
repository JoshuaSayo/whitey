import { describe, expect, it } from "vitest";
import { remember, withCorrections, type Correction } from "./corrections";

const learn = (...lines: [string, string][]) => lines.reduce<readonly Correction[]>((all, [read, text]) => remember(all, read, text), []);

describe("remembering corrected words", () => {
  it("fills in the same misreading, with what was read as a choice", () => {
    const known = learn(["Lunch with Marlsa", "Lunch with Marisa"]);
    expect(withCorrections(known, ["marlsa, 5 pm", "MARLSA, 5 PM"])).toEqual(["Marisa, 5 pm", "marlsa, 5 pm", "MARLSA, 5 PM"]);
    expect(withCorrections(known, ["Lunch at noon", "Launch"])).toEqual(["Lunch at noon", "Launch"]);
  });

  it("only offers the word for a similar misreading", () => {
    const known = learn(["Marlsa", "Marisa"]);
    expect(withCorrections(known, ["Ask Marlso"])).toEqual(["Ask Marlso", "Ask Marisa"]);
    expect(withCorrections(known, ["Ask Marisa"])).toEqual(["Ask Marisa"]);
  });

  it("only offers a word for a short reading, which can be a word of its own", () => {
    const known = learn(["go to bed", "go so bed"]);
    expect(withCorrections(known, ["to do"])).toEqual(["to do", "so do"]);
  });

  it("joins a word that was read as two, and takes one apart", () => {
    expect(withCorrections(learn(["see Ma risa", "see Marisa"]), ["Ma risa!"])[0]).toBe("Marisa!");
    expect(withCorrections(learn(["Thankyou Bea", "Thank you Bea"]), ["(thankyou)"])[0]).toBe("(Thank you)");
  });

  it("keeps accents and letters outside English", () => {
    expect(withCorrections(learn(["Nino", "Niño"]), ["nino"])[0]).toBe("Niño");
  });

  it("learns each misread word of a line", () => {
    expect(learn(["Marlsa and Tcddy", "Marisa and Teddy"])).toEqual([{ read: "marlsa", right: "Marisa" }, { read: "tcddy", right: "Teddy" }]);
  });

  it("learns nothing from right readings, capitals, punctuation or new words", () => {
    expect(learn(["buy milk", "buy milk"], ["buy milk", "Buy milk!"], ["Train", "Last train"], ["Train", "Tomorrow we fly"], ["buy milk", "buy"], ["", "Hello"], ["Hello", ""])).toEqual([]);
  });

  it("lets the newest correction win, and forgets one that was right this time", () => {
    const known = learn(["Jest", "Jess"], ["Jest", "Jean"]);
    expect(withCorrections(known, ["Jest"])).toEqual(["Jean", "Jest"]);
    expect(remember(known, "Jest a minute", "Jest a minute")).toEqual([]);
    expect(remember(known, "Jest", "Jean")).toEqual(known);
  });
});
