import { describe, expect, it } from "vitest";
import { joinHeard, simplePrompt } from "./simple";
import { coverage } from "./text";

describe("simplePrompt", () => {
  it("keeps every word the person said", () => {
    const said = "Hola. Quiero organizar el cumpleaños de mi hija. Son 20 niños. No quiero gastar más de 100 dólares. Debe ser al aire libre.";
    expect(coverage(said, simplePrompt(said, "es"))).toBe(1);
  });

  it("leads with the request and puts each limit once", () => {
    const out = simplePrompt("Son 20 niños. Quiero organizar un cumpleaños sin gastar mucho.", "es");
    expect(out.indexOf("organizar un cumpleaños")).toBeLessThan(out.indexOf("20 niños"));
    expect(out.match(/sin gastar mucho/g)).toHaveLength(1);
  });

  it("handles dictation, which comes without punctuation", () => {
    const said = "quiero escribir una carta para mi vecino porque hace mucho ruido de noche";
    expect(simplePrompt(said, "es")).toContain("Quiero escribir una carta para mi vecino porque hace mucho ruido de noche.");
  });

  it("leaves the questions to the AI instead of listing ready-made ones", () => {
    const out = simplePrompt("Quiero crear una aplicación para vender casas más rápido con pagos", "es");
    expect(out).toContain("hazme hasta 3 preguntas");
    expect(out).not.toContain("¿");
  });

  it("writes in the language of the request, or in the app's when it cannot tell", () => {
    expect(simplePrompt("I want to plan a trip with my family", "es")).toContain("Use plain words");
    expect(simplePrompt("Quiero planear un viaje con mi familia", "en")).toContain("Usa palabras simples");
    expect(simplePrompt("Pizza", "es")).toContain("Usa palabras simples");
  });

  it("returns nothing when there is nothing to work with", () => {
    expect(simplePrompt("  ... ", "es")).toBe("");
  });
});

describe("joinHeard", () => {
  it("adds what was heard to what was already written", () => {
    expect(joinHeard("Quiero", ["planear un viaje", " a Chile "])).toBe("Quiero planear un viaje a Chile");
  });

  it("keeps a short word when the next piece starts with the same letters", () => {
    expect(joinHeard("", ["no", "nosotros vamos"])).toBe("no nosotros vamos");
  });

  it("takes only the last result where each one replaces the earlier ones, even if it changes a word", () => {
    expect(joinHeard("Hola", ["quiero", "quiero plan", "quiero planear un viaje", ""], true)).toBe("Hola quiero planear un viaje");
  });
});
