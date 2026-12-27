import { describe, expect, it } from "vitest";
import { defaultLoadout, defaultSettings } from "../catalog";
import { Simulation } from "../engine";
import { DEFAULT_MODELS } from "../models";
import { SCENARIOS } from "../scenarios";
import { comparePrompts, promptScenarios, workloadFor, type CompareInput } from "./compare";
import { compilePrompt } from "./compile";
import { diffLines } from "./diff";
import { EXAMPLES } from "./examples";
import { analyze, confirmAll } from "./fixtures";
import { evaluateQuality, QUALITY_DIMENSIONS } from "./quality";
import { applyAnswers } from "./spec";

const e = EXAMPLES[5];
const initial = analyze(e.input);
const spec = confirmAll(applyAnswers(initial, e.answers));
const prompt = compilePrompt(spec, "specification");
const input: CompareInput = {
  initial, spec, prompt, scenario: workloadFor(spec.taskType), model: DEFAULT_MODELS[0], subagentModel: DEFAULT_MODELS[0],
  loadout: defaultLoadout(), settings: defaultSettings(), seeds: [1, 2, 3, 4, 5], ambiguityPenalty: 0,
};
const byId = (i: CompareInput) => Object.fromEntries(comparePrompts(i).map((m) => [m.id, m]));

describe("comparison in the simulator", () => {
  it("is reproducible and tags where every number comes from", () => {
    expect(comparePrompts(input)).toEqual(comparePrompts(input));
    const m = byId(input);
    expect(m.clarifications.origin).toBe("deterministic");
    expect(m.promptTokens.origin).toBe("estimate");
    expect(m.cost.origin).toBe("simulated");
    expect(m.realQuality).toMatchObject({ origin: "measured", a: null, b: null });
  });

  it("does not invent an advantage: only the prompt size differs", () => {
    const m = byId(input);
    expect(m.promptTokens.b!).toBeGreaterThan(m.promptTokens.a!);
    expect(m.success.a).toBe(m.success.b);
    expect(m.transitions.a).toBe(m.transitions.b);
    // The longer prompt is re-read on every turn, so it can only cost more.
    expect(m.cost.b!).toBeGreaterThan(m.cost.a!);
    const [a, b] = promptScenarios(input);
    const same = ({ id: _i, title: _t, prompt: _p, promptTokens: _n, ...rest }: typeof a) => rest;
    expect(same(a)).toEqual(same(b));
  });

  it("applies the ambiguity hypothesis only when the user sets it", () => {
    const [a, b] = promptScenarios({ ...input, ambiguityPenalty: 0.1 });
    expect(a.verifyDifficulty).toBeGreaterThan(b.verifyDifficulty);
    expect(b.verifyDifficulty).toBe(input.scenario.verifyDifficulty);
    const many = { ...input, ambiguityPenalty: 0.2, seeds: Array.from({ length: 20 }, (_, i) => i + 1) };
    expect(byId(many).retries.a!).toBeGreaterThan(byId(many).retries.b!);
  });

  it("reports criteria coverage as unavailable when there are no criteria", () => {
    expect(byId(input).criteria).toMatchObject({ b: spec.acceptanceCriteria.length, of: spec.acceptanceCriteria.length });
    expect(byId({ ...input, spec: { ...spec, acceptanceCriteria: [] } }).criteria).toMatchObject({ a: null, b: null });
  });

  it("keeps the built-in scenarios unchanged: no prompt size means zero", () => {
    const run = (scenario: (typeof SCENARIOS)[number]) => {
      const s = new Simulation({ scenario, orchestratorModel: DEFAULT_MODELS[0], subagentModel: DEFAULT_MODELS[0], loadout: defaultLoadout(), settings: defaultSettings(), seed: 7 });
      s.runToEnd();
      return [s.status, s.t, s.totals()];
    };
    for (const s of SCENARIOS) expect(run(s)).toEqual(run({ ...s, promptTokens: 0 }));
  });
});

describe("quality rubric", () => {
  it("covers the eight dimensions with evidence and never a percentage", () => {
    const q = evaluateQuality(initial, null);
    expect(q.map((d) => d.id)).toEqual([...QUALITY_DIMENSIONS]);
    const refs = evaluateQuality(analyze(EXAMPLES[0].input), null)[0].criteria.find((c) => c.id === "noOpenReferences")!;
    expect(refs).toMatchObject({ met: false, evidence: ["esta cuestión"] });
    expect(q.every((d) => Number.isInteger(d.met) && d.met <= d.judged)).toBe(true);
  });

  it("reflects answers, dropped content and the user's verdict", () => {
    const get = (id: string, q = evaluateQuality(spec, prompt)) => q.flatMap((d) => d.criteria).find((c) => c.id === id)!;
    expect(get("noBlockingQuestions").met).toBe(true);
    expect(get("nothingDropped").met).toBe(true);
    expect(get("userAgrees").met).toBeNull();
    expect(get("userAgrees", evaluateQuality({ ...spec, userVerdict: "partly" }, prompt)).met).toBe(false);
    expect(get("constraintsInPrompt", evaluateQuality(spec, { ...prompt, markdown: "Nada" })).met).toBe(false);
    expect(get("size").met).toBeNull();
  });
});

describe("diff", () => {
  it("rebuilds both sides", () => {
    const a = "one\ntwo\nthree\nfour\n";
    const b = "zero\none\nthree\n3b\nfour\n";
    const d = diffLines(a, b);
    expect(d.filter((l) => l.kind !== "add").map((l) => l.text).join("\n")).toBe(a.trim());
    expect(d.filter((l) => l.kind !== "del").map((l) => l.text).join("\n")).toBe(b.trim());
    expect(d.filter((l) => l.kind === "same")).toHaveLength(3);
    expect(diffLines("x", "x")).toEqual([{ kind: "same", text: "x" }]);
  });
});
