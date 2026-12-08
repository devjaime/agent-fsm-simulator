import type { HarnessSettings, Loadout } from "./catalog";
import { Simulation, type FailReason } from "./engine";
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
