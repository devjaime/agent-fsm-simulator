import { describe, expect, it } from "vitest";
import { defaultLoadout, defaultSettings } from "./catalog";
import { DEFAULT_MODELS as MODELS, findModel } from "./models";
import {
  applyOrcaSetup,
  defaultOrcaSettings,
  findOrcaScenario,
  gradeOrca,
  nextLaneStatus,
  ORCA_SCENARIOS,
  OrcaSimulation,
  type OrcaSettings,
} from "./orca";

const opus = findModel(MODELS, "claude-opus-5-5");
const sonnet = findModel(MODELS, "claude-sonnet-5-5");
const SEEDS = [1, 2, 3, 4, 5, 6];

function run(id: string, orca: Partial<OrcaSettings> = {}, seed = 1, naive = false) {
  const sc = findOrcaScenario(id);
  const base = naive
    ? applyOrcaSetup(sc, defaultLoadout(), defaultSettings(), defaultOrcaSettings())
    : { loadout: defaultLoadout(), settings: defaultSettings(), orca: defaultOrcaSettings() };
  const sim = new OrcaSimulation({
    scenario: sc, coordinatorModel: opus, agentModel: sonnet,
    loadout: base.loadout, settings: base.settings, orca: { ...base.orca, ...orca }, seed,
  });
  sim.runToEnd();
  return sim;
}

const sum = (id: string, orca: Partial<OrcaSettings>, key: keyof ReturnType<OrcaSimulation["totals"]>) =>
  SEEDS.reduce((acc, seed) => acc + Number(run(id, orca, seed).totals()[key]), 0);

describe("worktree lifecycle", () => {
  it("only moves along declared transitions", () => {
    expect(nextLaneStatus("creating", "created")).toBe("setup");
    expect(nextLaneStatus("review", "annotate")).toBe("working");
    expect(nextLaneStatus("merging", "conflict")).toBe("conflict");
    expect(nextLaneStatus("merged", "archive")).toBe("archived");
    expect(nextLaneStatus("archived", "created")).toBeNull();
    expect(nextLaneStatus("setup", "merge")).toBeNull();
  });
});

describe("orca run", () => {
  it("every scenario finishes before its time cap and every worktree ends archived or failed", () => {
    for (const sc of ORCA_SCENARIOS) {
      for (const naive of [true, false]) {
        const sim = run(sc.id, {}, 2, naive);
        expect(["success", "failed"]).toContain(sim.status);
        expect(sim.t).toBeLessThanOrEqual(sim.timeCap());
        if (sim.status === "success") expect(sim.lanes.every((l) => l.status === "archived" || l.status === "failed")).toBe(true);
      }
    }
  });

  it("agents sharing one folder step on each other; worktrees isolate them", () => {
    expect(sum("orca-feature-split", { isolation: "shared" }, "clobbers")).toBeGreaterThan(0);
    expect(sum("orca-feature-split", { isolation: "worktrees" }, "clobbers")).toBe(0);
  });

  it("worktrees isolate work, not integration: overlapping files conflict at merge", () => {
    expect(sum("orca-feature-split", { splitByBoundaries: false }, "conflicts")).toBeGreaterThan(0);
    expect(sum("orca-feature-split", { splitByBoundaries: true }, "conflicts")).toBe(0);
  });

  it("start-immediately runs commands before dependencies are installed; wait-for-setup does not", () => {
    expect(sum("orca-feature-split", { startup: "start-immediately", sharedDirectories: false }, "envFailures")).toBeGreaterThan(0);
    expect(sum("orca-feature-split", { startup: "wait-for-setup", sharedDirectories: false }, "envFailures")).toBe(0);
  });

  it("Yolo runs risky commands unasked; Manual asks the human and prevents incidents", () => {
    expect(sum("orca-feature-split", { permissions: "yolo" }, "incidents")).toBeGreaterThan(0);
    expect(sum("orca-feature-split", { permissions: "yolo" }, "approvals")).toBe(0);
    expect(sum("orca-feature-split", { permissions: "manual" }, "incidents")).toBe(0);
    expect(sum("orca-feature-split", { permissions: "manual" }, "approvals")).toBeGreaterThan(0);
  });

  it("shared directories cut disk use and setup time", () => {
    const shared = run("orca-feature-split", { sharedDirectories: true }).totals();
    const copies = run("orca-feature-split", { sharedDirectories: false }).totals();
    expect(shared.diskPeakMb).toBeLessThan(copies.diskPeakMb);
    expect(shared.setupSeconds).toBeLessThan(copies.setupSeconds);
  });

  it("best of N runs N worktrees with alternating models and keeps one diff", () => {
    const sim = run("orca-best-of-n", { bestOfN: 3 });
    expect(sim.lanes).toHaveLength(3);
    expect(sim.lanes[0].model.id).toBe(opus.id);
    expect(sim.lanes[1].model.id).toBe(sonnet.id);
    expect(sim.lanes.filter((l) => l.outcome === "merged").length).toBeLessThanOrEqual(1);
    if (sim.status === "success") expect(sim.lanes.filter((l) => l.outcome === "discarded").length).toBeGreaterThan(0);
  });

  it("a coordinator that sleeps until worker_done reads far fewer tokens than one that polls", () => {
    const event = sum("orca-checkout-qa", { coordinator: "event" }, "coordinatorTokens");
    const polling = sum("orca-checkout-qa", { coordinator: "polling" }, "coordinatorTokens");
    expect(event).toBeGreaterThan(0);
    expect(polling).toBeGreaterThan(event * 2);
  });

  it("careful review sends notes back to the agent and ships fewer bugs than a rubber stamp", () => {
    expect(sum("orca-feature-split", { review: "careful" }, "annotations")).toBeGreaterThan(0);
    expect(sum("orca-feature-split", { review: "careful" }, "escaped")).toBeLessThan(sum("orca-feature-split", { review: "rubber-stamp" }, "escaped"));
  });

  it("grades the fixed setup above the naive setup of each scenario", () => {
    for (const sc of ORCA_SCENARIOS) {
      const stars = (naive: boolean) => SEEDS.reduce((acc, seed) => acc + gradeOrca(run(sc.id, {}, seed, naive)).stars, 0);
      expect(stars(false)).toBeGreaterThan(stars(true));
    }
  });
});
