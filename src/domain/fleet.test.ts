import { describe, expect, it } from "vitest";
import { defaultLoadout, defaultSettings } from "./catalog";
import {
  applyFleetSetup,
  defaultFleetSettings,
  findFleetScenario,
  FleetSimulation,
  nextTaskStatus,
  TASK_TRANSITIONS,
  type FleetSettings,
} from "./fleet";
import { findModel, cloneModels } from "./models";

const models = cloneModels();
const sonnet = findModel(models, "claude-sonnet-5-5");
const haiku = findModel(models, "claude-haiku-5-5");

/** A well-run fleet: code queue, atomic claims, leases, capped retries, backoff, lint + CI. */
const GOOD: Partial<FleetSettings> = {
  dispatcher: "queue", atomicClaim: true, leaseTimeout: true, maxAttempts: 3, backoff: true, checks: "lint", ciTests: true,
};

function run(scenarioId: string, fleet: Partial<FleetSettings>, seed = 7, worker = sonnet) {
  const sc = findFleetScenario(scenarioId);
  const setup = applyFleetSetup(sc, defaultLoadout(), defaultSettings(), defaultFleetSettings());
  const sim = new FleetSimulation({
    scenario: sc,
    dispatcherModel: sonnet,
    workerModel: worker,
    loadout: setup.loadout,
    settings: setup.settings,
    fleet: { ...setup.fleet, ...fleet },
    seed,
  });
  sim.runToEnd();
  return sim;
}

describe("fleet task table", () => {
  it("only allows declared task transitions", () => {
    expect(nextTaskStatus("pending", "pass")).toBeNull();
    expect(nextTaskStatus("merged", "claim")).toBeNull();
    expect(nextTaskStatus("pending", "claim")).toBe("claimed");
    const sim = run("db-1000", GOOD);
    const declared = new Set(TASK_TRANSITIONS.map((t) => `${t.from}|${t.event}|${t.to}`));
    for (const task of sim.tasks) for (const h of task.history) expect(declared.has(`${h.from}|${h.event}|${h.to}`)).toBe(true);
  });

  it("is deterministic for a seed", () => {
    const a = run("release-fuzz", GOOD, 3).totals();
    const b = run("release-fuzz", GOOD, 3).totals();
    expect(a).toEqual(b);
  });

  it("finishes 1000 tasks with a well-run fleet, every task terminal", () => {
    const sim = run("db-1000", GOOD);
    const tt = sim.totals();
    expect(sim.status).toBe("success");
    expect(sim.tasks).toHaveLength(1000);
    expect(tt.merged + tt.reverted + tt.dead).toBe(1000);
    expect(tt.delivered).toBeGreaterThanOrEqual(0.95);
  });
});

describe("fleet failure modes", () => {
  it("naive read-then-update claims duplicate work; atomic claims never do", () => {
    expect(run("db-1000", { ...GOOD, atomicClaim: false }).totals().duplicates).toBeGreaterThan(20);
    expect(run("db-1000", GOOD).totals().duplicates).toBe(0);
  });

  it("without a lease timeout, crashed agents leave tasks stuck and the run fails", () => {
    const stuck = run("db-1000", { ...GOOD, leaseTimeout: false });
    expect(stuck.status).toBe("failed");
    expect(stuck.failReason?.code).toBe("stuck");
    expect(run("db-1000", GOOD).totals().leaseExpired).toBeGreaterThan(0);
  });

  it("capped retries dead-letter poison tasks and spend less than unlimited retries", () => {
    const capped = run("db-1000", GOOD).totals();
    const unlimited = run("db-1000", { ...GOOD, maxAttempts: 99 }).totals();
    expect(capped.dead).toBeGreaterThan(0);
    expect(capped.cost).toBeLessThan(unlimited.cost);
  });

  it("naive retries under a rate limit get the fleet blocked; backoff does not", () => {
    const naive = run("db-1000", { ...GOOD, backoff: false, concurrency: 200 }).totals();
    const backoff = run("db-1000", { ...GOOD, backoff: true, concurrency: 200 }).totals();
    expect(naive.rateLimited).toBeGreaterThan(0);
    expect(naive.blockedSeconds).toBeGreaterThan(0);
    expect(backoff.blockedSeconds).toBe(0);
  });

  it("an LLM dispatcher is a bottleneck compared to a code queue", () => {
    const llm = run("db-1000", { ...GOOD, dispatcher: "llm" });
    const queue = run("db-1000", GOOD);
    expect(llm.status === "failed" || llm.t > queue.t * 1.5).toBe(true);
    expect(llm.dispatcher?.turns ?? 0).toBeGreaterThan(0);
  });
});

describe("one correction, one check", () => {
  it("a lint rule stops the recurring mistake from merging; a prose rule only reduces it", () => {
    const lint = run("one-check", { ...GOOD, checks: "lint" }, 5, haiku).totals();
    const prose = run("one-check", { ...GOOD, checks: "prose" }, 5, haiku).totals();
    const none = run("one-check", { ...GOOD, checks: "none" }, 5, haiku).totals();
    expect(lint.escapedMistakes).toBe(0);
    expect(prose.escapedMistakes).toBeGreaterThan(0);
    expect(prose.escapedMistakes).toBeLessThan(none.escapedMistakes);
    expect(lint.revertRate).toBeLessThan(prose.revertRate);
  });
});
