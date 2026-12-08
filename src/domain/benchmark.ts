import type { HarnessSettings, Loadout } from "./catalog";
import { Simulation, type FailReason } from "./engine";
import { FleetSimulation, type FleetScenario, type FleetSettings } from "./fleet";
import type { ModelProfile } from "./models";
import type { Scenario } from "./scenarios";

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
