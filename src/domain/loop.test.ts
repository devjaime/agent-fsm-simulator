import { describe, expect, it } from "vitest";
import { billCall, coreAgent, toolSuccess } from "./agentcore";
import { defaultLoadout, defaultSettings } from "./catalog";
import { Simulation } from "./engine";
import { layerPasses, think } from "./loop";
import { cloneModels, findModel, type ModelProfile } from "./models";
import { createRng } from "./rng";
import { findScenario } from "./scenarios";

const glm = findModel(cloneModels(), "glm-5-4");
/** The same profile without the loop, to isolate what the architecture changes. */
const plain: ModelProfile = { ...glm, loop: undefined };

function run(model: ModelProfile, seed: number, scenario = "feature-multi") {
  const s = new Simulation({
    scenario: findScenario(scenario), orchestratorModel: model, subagentModel: model,
    loadout: defaultLoadout(), settings: defaultSettings(), seed,
  });
  s.runToEnd();
  return s;
}

describe("GLM-5.4 Loop Transformer", () => {
  it("carries Z.ai's official specs", () => {
    // https://docs.z.ai/guides/llm/glm-5.4, /guides/overview/pricing and config.json on Hugging Face.
    expect(glm).toMatchObject({ specs: "official", contextWindow: 1_048_576, maxOutput: 128_000, priceIn: 1.4, priceOut: 4.4 });
    expect(glm.speed).toBeGreaterThanOrEqual(70);
    expect(glm.speed).toBeLessThanOrEqual(80);
  });

  it("runs 28 of its 78 layers twice: 106 layer passes per token", () => {
    const l = glm.loop!;
    expect([l.prelude, l.block, l.coda, l.passes]).toEqual([26, 28, 24, 2]);
    expect(l.prelude + l.block + l.coda).toBe(78);
    expect(layerPasses(l)).toBe(106);
  });

  it("bills cache reads at Z.ai's $0.26 per 1M", () => {
    const a = coreAgent("a", "a", glm, 1_000_000, 0);
    billCall(a, 0, true, false);
    expect(billCall(a, 0, true, false)).toBeCloseTo(0.26, 6);
  });

  it("writes 10-14% fewer thinking tokens on an ordinary turn", () => {
    const a = { model: { ...glm, loop: { ...glm.loop!, marathonChance: 0 } }, deepThink: false, marathons: 0 };
    const out = think(a, 1_000, createRng(1));
    expect(out).toBeGreaterThanOrEqual(860);
    expect(out).toBeLessThanOrEqual(900);
    expect(a).toMatchObject({ deepThink: false, marathons: 0 });
  });

  it("sometimes falls into marathon thinking: far more tokens, better odds on the next step", () => {
    const a = { model: { ...glm, loop: { ...glm.loop!, marathonChance: 1 } }, deepThink: false, marathons: 0 };
    expect(think(a, 1_000, createRng(1))).toBeGreaterThan(4_000);
    expect(a).toMatchObject({ deepThink: true, marathons: 1 });
    expect(toolSuccess(glm, 0.3, true)).toBeGreaterThan(toolSuccess(glm, 0.3));
  });

  it("gains more from the loop the harder the step", () => {
    const gain = (d: number) => toolSuccess(glm, d) / toolSuccess(plain, d);
    expect(gain(0)).toBeCloseTo(1, 6);
    expect(gain(0.3)).toBeGreaterThan(gain(0.1));
  });

  it("leaves models without a loop untouched and draws no randomness for them", () => {
    const rng = createRng(7);
    const a = { model: plain, deepThink: false, marathons: 0 };
    expect(think(a, 1_000, rng)).toBe(1_000);
    expect(rng.next()).toBe(createRng(7).next());
  });

  it("shows marathons in a run's log, deterministically", () => {
    const seed = Array.from({ length: 30 }, (_, i) => i + 1).find((n) => run(glm, n).root.marathons > 0)!;
    const a = run(glm, seed);
    const b = run(glm, seed);
    expect(a.events.some((e) => e.code === "marathon")).toBe(true);
    expect([a.t, a.totals().cost]).toEqual([b.t, b.totals().cost]);
  });
});
