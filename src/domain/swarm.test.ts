import { describe, expect, it } from "vitest";
import { defaultLoadout, defaultSettings } from "./catalog";
import { DEFAULT_MODELS as MODELS, findModel } from "./models";
import {
  applySwarmSetup,
  defaultSwarmSettings,
  findSwarmScenario,
  gradeSwarm,
  SWARM_SCENARIOS,
  SwarmSimulation,
  type SwarmSettings,
} from "./swarm";

const opus = findModel(MODELS, "claude-opus-5-5");
const sonnet = findModel(MODELS, "claude-sonnet-5-5");

function run(id: string, swarm: Partial<SwarmSettings> = {}, seed = 1, naive = false) {
  const sc = findSwarmScenario(id);
  const base = naive
    ? applySwarmSetup(sc, defaultLoadout(), defaultSettings(), defaultSwarmSettings())
    : { loadout: defaultLoadout(), settings: defaultSettings(), swarm: defaultSwarmSettings() };
  const sim = new SwarmSimulation({
    scenario: sc, orchestratorModel: opus, agentModel: sonnet,
    loadout: base.loadout, settings: base.settings, swarm: { ...base.swarm, ...swarm }, seed,
  });
  sim.runToEnd();
  return sim;
}

describe("swarm target", () => {
  it("builds the same attack surface for the same seed", () => {
    const sc = findSwarmScenario("swarm-substrate");
    const make = () =>
      new SwarmSimulation({
        scenario: sc, orchestratorModel: opus, agentModel: sonnet, loadout: defaultLoadout(),
        settings: defaultSettings(), swarm: defaultSwarmSettings(), seed: 42,
      });
    const a = make();
    const b = make();
    expect(a.nodes.map((n) => [n.kind, n.vuln?.category ?? null])).toEqual(b.nodes.map((n) => [n.kind, n.vuln?.category ?? null]));
    expect(a.nodes).toHaveLength(sc.nodes);
    expect(a.nodes.filter((n) => n.vuln)).toHaveLength(sc.vulns);
  });

  it("every artifact a chained vulnerability needs is leaked by some node", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const sim = new SwarmSimulation({
        scenario: findSwarmScenario("swarm-specialists"), orchestratorModel: opus, agentModel: sonnet,
        loadout: defaultLoadout(), settings: defaultSettings(), swarm: defaultSwarmSettings(), seed,
      });
      const needed = new Set(sim.nodes.flatMap((n) => (n.vuln?.needs ? [n.vuln.needs] : [])));
      const leaked = new Set(sim.nodes.flatMap((n) => (n.leaks ? [n.leaks] : [])));
      for (const art of needed) expect(leaked.has(art)).toBe(true);
      expect(needed.size).toBeGreaterThan(0);
    }
  });
});

describe("swarm run", () => {
  it("every scenario finishes before its time cap with valid agent transitions", () => {
    for (const sc of SWARM_SCENARIOS) {
      for (const naive of [true, false]) {
        const sim = run(sc.id, {}, 3, naive);
        expect(["success", "failed"]).toContain(sim.status);
        expect(sim.t).toBeLessThanOrEqual(sim.timeCap());
      }
    }
  });

  it("specialists routed by an orchestrator never find the vulnerabilities outside their category (bias)", () => {
    const sim = run("swarm-specialists", { topology: "orchestrator" });
    expect(sim.orchestrator).not.toBeNull();
    const nonObvious = sim.nodes.filter((n) => n.vuln && !n.vuln.obvious);
    expect(nonObvious.length).toBeGreaterThan(0);
    expect(nonObvious.every((n) => !n.vuln!.found)).toBe(true);
  });

  it("identical agents find vulnerabilities the specialists miss", () => {
    const swarm = run("swarm-specialists", { topology: "swarm" });
    const classic = run("swarm-specialists", { topology: "orchestrator" });
    expect(swarm.orchestrator).toBeNull();
    expect(swarm.nodes.some((n) => n.vuln?.found && !n.vuln.obvious)).toBe(true);
    expect(swarm.totals().found).toBeGreaterThan(classic.totals().found);
  });

  it("without a substrate and a shared graph, agents probe the same nodes again", () => {
    const naive = run("swarm-substrate", { substrate: false, sharedDb: false });
    const coordinated = run("swarm-substrate", { substrate: true, sharedDb: true });
    expect(naive.totals().duplicates).toBeGreaterThan(coordinated.totals().duplicates);
    expect(coordinated.totals().duplicates).toBe(0);
  });

  it("the agent chat lets agents borrow artifacts to exploit chained vulnerabilities", () => {
    const sum = (chat: boolean, key: "answers" | "foundChained") =>
      [1, 2, 3, 4].reduce((acc, seed) => acc + run("swarm-substrate", { chat }, seed).totals()[key], 0);
    expect(sum(true, "answers")).toBeGreaterThan(0);
    expect(sum(false, "answers")).toBe(0);
    expect(sum(true, "foundChained")).toBeGreaterThan(sum(false, "foundChained"));
  });

  it("leaders are elected only when leadership is on, and can be deposed", () => {
    const off = run("swarm-substrate", { leaders: false });
    expect(off.totals().leadersElected).toBe(0);
    const on = run("swarm-substrate", { leaders: true });
    expect(on.totals().leadersElected).toBeGreaterThan(0);
    expect(on.events.some((e) => e.code === "sw_leader")).toBe(true);
  });

  it("grades a coordinated swarm above the naive setup of each scenario", () => {
    for (const sc of SWARM_SCENARIOS) {
      const stars = (naive: boolean) => [1, 2, 3, 4, 5].reduce((acc, seed) => acc + gradeSwarm(run(sc.id, {}, seed, naive)).stars, 0);
      expect(stars(false)).toBeGreaterThan(stars(true));
    }
  });
});
