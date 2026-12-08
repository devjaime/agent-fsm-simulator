import { it } from "vitest";
import { defaultLoadout, defaultSettings } from "./catalog";
import { applyFleetSetup, defaultFleetSettings, FLEET_SCENARIOS, FleetSimulation, gradeFleet } from "./fleet";
import { cloneModels } from "./models";
/** Fleet scenario × model matrix: naive setup vs well-run fleet. Run with CALIBRATE=1. */
it.skipIf(!process.env.CALIBRATE)("fleet calibration matrix", () => {
  const ms = cloneModels().filter((m) => ["haiku", "sonnet", "opus-5-5", "deepseek", "gemini-3-8", "glm"].some((k) => m.id.includes(k)));
  for (const sc of FLEET_SCENARIOS) {
    for (const mode of ["naive", "good"] as const) {
      for (const m of ms) {
        const st = applyFleetSetup(sc, defaultLoadout(), defaultSettings(), defaultFleetSettings());
        const fleet = mode === "naive" ? st.fleet : { ...defaultFleetSettings(), concurrency: sc.tasks >= 1000 ? 100 : st.fleet.concurrency };
        const rows = [1, 2, 3].map((seed) => { const sim = new FleetSimulation({ scenario: sc, dispatcherModel: m, workerModel: m, loadout: st.loadout, settings: st.settings, fleet, seed }); sim.runToEnd(); const tt = sim.totals(); return { st: sim.status === "success" ? 1 : 0, fail: sim.failReason?.code ?? "", t: sim.t, cost: tt.cost, del: tt.delivered, rr: tt.revertRate, stars: gradeFleet(sim).stars }; });
        const avg = (k: "t" | "cost" | "del" | "rr" | "stars") => rows.reduce((a, r) => a + r[k], 0) / rows.length;
        console.log(`${sc.id.padEnd(13)} ${mode.padEnd(5)} ${m.short.padEnd(16)} ok=${rows.reduce((a, r) => a + r.st, 0)}/3 ${rows.map((r) => r.fail).join(",").padEnd(14)} t=${avg("t").toFixed(0).padStart(5)} $=${avg("cost").toFixed(1).padStart(6)} del=${avg("del").toFixed(2)} rr=${(avg("rr") * 100).toFixed(1)}% ★=${avg("stars").toFixed(1)}`);
      }
    }
  }
}, 120000);
