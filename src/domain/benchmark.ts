import type { HarnessSettings, Loadout } from "./catalog";
import { Simulation, type FailReason } from "./engine";
import { FleetSimulation, type FleetScenario, type FleetSettings } from "./fleet";
import type { ModelProfile } from "./models";
import { gradeOrca, OrcaSimulation, type OrcaScenario, type OrcaSettings } from "./orca";
import type { Scenario } from "./scenarios";
import { gradeSwarm, SwarmSimulation, type SwarmScenario, type SwarmSettings } from "./swarm";

export interface BenchInput {
  scenario: Scenario;
  loadout: Loadout;
  settings: HarnessSettings;
  /** null = subagents use the same model as the orchestrator. */
  subagentModel: ModelProfile | null;
  seeds: number[];
}

export interface BenchRow {
  model: ModelProfile;
  runs: number;
  successRate: number;
  avgCost: number;
  avgTime: number;
  avgPeakFill: number;
  avgPeakTokens: number;
  avgLoops: number;
  avgCompactions: number;
  failures: Record<string, number>;
}

export function benchmarkModel(input: BenchInput, model: ModelProfile): BenchRow {
  let ok = 0, cost = 0, time = 0, peakFill = 0, peakTokens = 0, loops = 0, compactions = 0;
  const failures: Record<string, number> = {};
  for (const seed of input.seeds) {
    const sim = new Simulation({
      scenario: input.scenario,
      orchestratorModel: model,
      subagentModel: input.subagentModel ?? model,
      loadout: input.loadout,
      settings: input.settings,
      seed,
    });
    sim.runToEnd();
    const t = sim.totals();
    if (sim.status === "success") ok++;
    else {
      const key = failureBucket(sim.failReason);
      failures[key] = (failures[key] ?? 0) + 1;
    }
    cost += t.cost;
    time += sim.t;
    peakFill += sim.root.peakFill;
    peakTokens += sim.root.peakTokens;
    loops += t.loops;
    compactions += t.compactions;
  }
  const n = input.seeds.length;
  return {
    model, runs: n, successRate: ok / n, avgCost: cost / n, avgTime: time / n,
    avgPeakFill: peakFill / n, avgPeakTokens: peakTokens / n, avgLoops: loops / n,
    avgCompactions: compactions / n, failures,
  };
}

export function failureBucket(reason: FailReason | null): string {
  if (!reason) return "unknown";
  if (reason.code === "time_limit") return "turn_limit";
  return reason.code;
}

export function seedsFrom(start: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => start + i * 7919);
}

export interface FleetBenchInput {
  scenario: FleetScenario;
  loadout: Loadout;
  settings: HarnessSettings;
  fleet: FleetSettings;
  seeds: number[];
}

export interface FleetBenchRow {
  model: ModelProfile;
  runs: number;
  successRate: number;
  avgDelivered: number;
  avgRevertRate: number;
  avgCost: number;
  avgTime: number;
  avgRateLimited: number;
  failures: Record<string, number>;
}

/** Same fleet harness for every model: the model runs the task agents (and the dispatcher, if it is an LLM). */
export function benchmarkFleetModel(input: FleetBenchInput, model: ModelProfile): FleetBenchRow {
  let ok = 0, delivered = 0, revertRate = 0, cost = 0, time = 0, rateLimited = 0;
  const failures: Record<string, number> = {};
  for (const seed of input.seeds) {
    const sim = new FleetSimulation({
      scenario: input.scenario, dispatcherModel: model, workerModel: model,
      loadout: input.loadout, settings: input.settings, fleet: input.fleet, seed,
    });
    sim.runToEnd();
    const t = sim.totals();
    if (sim.status === "success") ok++;
    else {
      const key = sim.failReason?.code ?? "unknown";
      failures[key] = (failures[key] ?? 0) + 1;
    }
    delivered += t.delivered;
    revertRate += t.revertRate;
    cost += t.cost;
    time += sim.t;
    rateLimited += t.rateLimited;
  }
  const n = input.seeds.length;
  return {
    model, runs: n, successRate: ok / n, avgDelivered: delivered / n, avgRevertRate: revertRate / n,
    avgCost: cost / n, avgTime: time / n, avgRateLimited: rateLimited / n, failures,
  };
}

/** One row of the swarm or Orca benchmark: the same harness, one model in every agent seat. */
export interface ModeBenchRow {
  model: ModelProfile;
  runs: number;
  successRate: number;
  avgStars: number;
  /** Swarm: share of vulns found. Orca: share of required worktrees landed. */
  avgScore: number;
  avgCost: number;
  avgTime: number;
  failures: Record<string, number>;
}

interface ModeRun {
  status: string;
  t: number;
  failReason: { code: string } | null;
  runToEnd(): void;
}

function benchRuns<S extends ModeRun>(seeds: number[], model: ModelProfile, make: (seed: number) => S, grade: (sim: S) => { stars: number; score: number; cost: number }): ModeBenchRow {
  let ok = 0, stars = 0, score = 0, cost = 0, time = 0;
  const failures: Record<string, number> = {};
  for (const seed of seeds) {
    const sim = make(seed);
    sim.runToEnd();
    const g = grade(sim);
    if (sim.status === "success") ok++;
    else {
      const key = sim.failReason?.code ?? "unknown";
      failures[key] = (failures[key] ?? 0) + 1;
    }
    stars += g.stars;
    score += g.score;
    cost += g.cost;
    time += sim.t;
  }
  const n = seeds.length;
  return { model, runs: n, successRate: ok / n, avgStars: stars / n, avgScore: score / n, avgCost: cost / n, avgTime: time / n, failures };
}

export interface SwarmBenchInput {
  scenario: SwarmScenario;
  loadout: Loadout;
  settings: HarnessSettings;
  swarm: SwarmSettings;
  seeds: number[];
}

export function benchmarkSwarmModel(input: SwarmBenchInput, model: ModelProfile): ModeBenchRow {
  return benchRuns(
    input.seeds, model,
    (seed) => new SwarmSimulation({ scenario: input.scenario, orchestratorModel: model, agentModel: model, loadout: input.loadout, settings: input.settings, swarm: input.swarm, seed }),
    (sim) => ({ stars: gradeSwarm(sim).stars, score: sim.totals().foundShare, cost: sim.totals().cost }),
  );
}

export interface OrcaBenchInput {
  scenario: OrcaScenario;
  loadout: Loadout;
  settings: HarnessSettings;
  orca: OrcaSettings;
  seeds: number[];
}

export function benchmarkOrcaModel(input: OrcaBenchInput, model: ModelProfile): ModeBenchRow {
  return benchRuns(
    input.seeds, model,
    (seed) => new OrcaSimulation({ scenario: input.scenario, coordinatorModel: model, agentModel: model, loadout: input.loadout, settings: input.settings, orca: input.orca, seed }),
    (sim) => ({ stars: gradeOrca(sim).stars, score: sim.totals().landedShare, cost: sim.totals().cost }),
  );
}
