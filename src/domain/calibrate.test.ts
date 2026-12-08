import { it } from "vitest";
import { benchmarkModel, seedsFrom } from "./benchmark";
import { defaultLoadout, defaultSettings } from "./catalog";
import { cloneModels } from "./models";
import { applySetup, SCENARIOS } from "./scenarios";

/** Prints a scenario × model matrix: naive setup vs tuned harness. Run with CALIBRATE=1. */
it.skipIf(!process.env.CALIBRATE)("calibration matrix", () => {
  const models = cloneModels().filter((m) => (process.env.MODELS ?? "opus,sonnet,haiku,deepseek").split(",").some((k) => m.id.includes(k)));
  for (const sc of SCENARIOS) {
    console.log(`\n## ${sc.id} (challenge $${sc.challenge.maxCost}, ${sc.challenge.maxTime}s)`);
    for (const mode of ["naive", "tuned"] as const) {
      const base = { loadout: { ...defaultLoadout(), hooks: { loopGuard: true, contextMonitor: false, safetyGuard: true } }, settings: { ...defaultSettings(), toolSearch: true } };
      const { loadout, settings } = mode === "naive" ? applySetup(sc, defaultLoadout(), defaultSettings()) : base;
      for (const m of models) {
        const r = benchmarkModel({ scenario: sc, loadout, settings, subagentModel: null, seeds: seedsFrom(1, 25) }, m);
        console.log(
          `${mode} ${r.model.short.padEnd(16)} ok ${(r.successRate * 100).toFixed(0).padStart(3)}%  $${r.avgCost.toFixed(2).padStart(6)}  t ${r.avgTime.toFixed(0).padStart(5)}s  peak ${(r.avgPeakFill * 100).toFixed(0).padStart(3)}% ${(r.avgPeakTokens / 1000).toFixed(0).padStart(4)}k  loops ${r.avgLoops.toFixed(1)}  cmp ${r.avgCompactions.toFixed(1)}  ${JSON.stringify(r.failures)}`,
        );
      }
    }
  }
});
