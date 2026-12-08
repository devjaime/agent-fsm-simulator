import { describe, expect, it } from "vitest";
import { benchmarkModel, seedsFrom } from "./benchmark";
import { defaultLoadout, defaultSettings, startupTokens, type HarnessSettings, type Loadout } from "./catalog";
import { Simulation } from "./engine";
import { nextState, TRANSITIONS } from "./fsm";
import { cloneModels, findModel } from "./models";
import { findScenario } from "./scenarios";

const models = cloneModels();
const opus = findModel(models, "claude-opus-5-5");
const small = findModel(models, "small-128k");

function sim(scenarioId: string, seed: number, over: { settings?: Partial<HarnessSettings>; loadout?: Partial<Loadout> } = {}) {
  const s = new Simulation({
    scenario: findScenario(scenarioId),
    orchestratorModel: opus,
    subagentModel: opus,
    loadout: { ...defaultLoadout(), ...over.loadout },
    settings: { ...defaultSettings(), ...over.settings },
    seed,
  });
  s.runToEnd();
  return s;
}

function bench(scenarioId: string, model = opus, over: { settings?: Partial<HarnessSettings>; loadout?: Partial<Loadout> } = {}, n = 30) {
  return benchmarkModel({
    scenario: findScenario(scenarioId),
    loadout: { ...defaultLoadout(), ...over.loadout },
    settings: { ...defaultSettings(), ...over.settings },
    subagentModel: null,
    seeds: seedsFrom(1, n),
  }, model);
}

describe("state machine", () => {
  it("rejects transitions that are not declared", () => {
    expect(nextState("idle", "result")).toBeNull();
    expect(nextState("done", "overflow")).toBeNull();
    expect(nextState("planning", "overflow")).toBe("failed");
  });

  it("only ever records declared transitions during a run", () => {
    const allowed = new Set(TRANSITIONS.map((t) => `${t.event}|${t.to}`));
    for (const seed of seedsFrom(3, 10)) {
      const s = sim("feature-multi", seed);
      for (const a of s.agents) {
        for (const key of Object.keys(a.transitions)) {
          const [, event, to] = key.split("|");
          expect(allowed.has(`${event}|${to}`)).toBe(true);
        }
      }
    }
  });
});

describe("simulation", () => {
  it("is deterministic for a given seed", () => {
    const a = sim("research-fanout", 42);
    const b = sim("research-fanout", 42);
    expect(a.t).toBe(b.t);
    expect(a.status).toBe(b.status);
    expect(a.totals().cost).toBe(b.totals().cost);
    expect(a.agents.length).toBe(b.agents.length);
  });

  it("finishes a quick fix with a strong model and no subagents", () => {
    const r = bench("quick-fix");
    expect(r.successRate).toBeGreaterThan(0.85);
    const s = sim("quick-fix", 7);
    expect(s.agents.length).toBe(1);
  });

  it("delegation keeps the orchestrator context thinner on reading-heavy work", () => {
    const solo = bench("research-fanout", opus, { settings: { delegation: "never" } });
    const team = bench("research-fanout", opus, { settings: { delegation: "auto" } });
    expect(team.avgPeakTokens).toBeLessThan(solo.avgPeakTokens * 0.6);
  });

  it("a 128K-window model overflows on the log bomb without compaction", () => {
    const r = bench("log-bomb", small, { settings: { autoCompact: false, delegation: "never" } });
    expect(r.failures.overflow ?? 0).toBeGreaterThanOrEqual(r.runs * 0.5);
    const big = bench("log-bomb", opus, { settings: { autoCompact: false, delegation: "never" } });
    expect(big.failures.overflow ?? 0).toBeLessThan(r.failures.overflow ?? 0);
  });

  it("the loop-guard hook rescues the flaky loop trap", () => {
    const off = bench("flaky-loop", opus, { settings: { autoRetryLoop: true }, loadout: { hooks: { loopGuard: false, contextMonitor: false, safetyGuard: true } } });
    const on = bench("flaky-loop", opus, { settings: { autoRetryLoop: true }, loadout: { hooks: { loopGuard: true, contextMonitor: false, safetyGuard: true } } });
    expect(on.successRate).toBeGreaterThanOrEqual(off.successRate);
    expect(on.avgCost).toBeLessThan(off.avgCost * 0.8);
    expect(on.avgTime).toBeLessThan(off.avgTime);
  });

  it("tool search shrinks startup context when many MCP servers are installed", () => {
    const l = { ...defaultLoadout(), mcpServers: 30 };
    const eager = startupTokens(l, { ...defaultSettings(), toolSearch: false }, "orchestrator").total;
    const deferred = startupTokens(l, { ...defaultSettings(), toolSearch: true }, "orchestrator").total;
    expect(eager - deferred).toBeGreaterThan(100_000);
  });

  it("every turn re-reads the whole context, so caching cuts input cost", () => {
    const cached = bench("feature-multi", opus, { settings: { promptCaching: true } }, 15);
    const raw = bench("feature-multi", opus, { settings: { promptCaching: false } }, 15);
    expect(cached.avgCost).toBeLessThan(raw.avgCost * 0.6);
  });
});

describe("Gemini 4 profiles", () => {
  // Prices and limits from https://aistudio.google.com/docs/pricing and /docs/models (Dec 2026).
  it.each([
    ["gemini-4-carbon", 4, 20],
    ["gemini-4-neon", 3, 15],
    ["gemini-4-hydrogen", 1.5, 7.5],
  ])("%s carries Google's official prices and 1M context", (id, priceIn, priceOut) => {
    const m = findModel(models, id);
    expect(m).toMatchObject({ family: "google", specs: "official", priceIn, priceOut, contextWindow: 1_048_576, maxOutput: 65_536 });
    expect(m.longContext).toBeUndefined();
  });

  it("runs a delegated mission to completion as orchestrator and subagent", () => {
    const carbon = findModel(models, "gemini-4-carbon");
    const neon = findModel(models, "gemini-4-neon");
    const s = new Simulation({
      scenario: findScenario("research-fanout"),
      orchestratorModel: carbon,
      subagentModel: neon,
      loadout: defaultLoadout(),
      settings: { ...defaultSettings(), delegation: "auto" },
      seed: 1,
    });
    s.runToEnd();
    expect(s.status).toBe("success");
    expect(s.agents.length).toBeGreaterThan(1);
  });
});
