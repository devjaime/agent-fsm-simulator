import type { HarnessSettings, Loadout } from "../catalog";
import { Simulation } from "../engine";
import type { ModelProfile } from "../models";
import { findScenario, type Scenario } from "../scenarios";
import { KEEP_THRESHOLD } from "./compile";
import { openQuestions } from "./spec";
import { coverage, estimateTokens } from "./text";
import type { CompiledPrompt, IntentSpecification } from "./types";

/**
 * Where a number comes from:
 * - deterministic: counted in the texts or the specification.
 * - estimate: a rule of thumb (characters / 4).
 * - simulated: averages of the seeded engine, whose task model does not read the prompt.
 * - measured: from a real execution. Citripio runs none, so it is always unavailable.
 */
export type MetricOrigin = "deterministic" | "estimate" | "simulated" | "measured";
export type MetricUnit = "count" | "tokens" | "usd" | "seconds" | "ratio";

export interface Metric {
  id: string;
  origin: MetricOrigin;
  unit: MetricUnit;
  /** Null = not available. */
  a: number | null;
  b: number | null;
  /** Denominator, for "2 of 3" metrics. */
  of?: number;
}

export interface CompareInput {
  /** The specification right after the analysis, before any answer: what prompt A leaves open. */
  initial: IntentSpecification;
  spec: IntentSpecification;
  prompt: CompiledPrompt;
  /** Workload used for both runs. */
  scenario: Scenario;
  model: ModelProfile;
  subagentModel: ModelProfile;
  loadout: Loadout;
  settings: HarnessSettings;
  seeds: readonly number[];
  /**
   * Hypothesis of the user, 0 by default: extra probability, per open question, that the final
   * check finds the work does not match the intent. The simulator has no data for this value.
   */
  ambiguityPenalty: number;
}

/** Built-in workload that stands in for each kind of task. The same one is used for A and B. */
const WORKLOAD: Record<string, string> = {
  bugfix: "quick-fix", content: "quick-fix", general: "quick-fix", custom: "quick-fix",
  software: "feature-multi", architecture: "feature-multi", data: "feature-multi",
  research: "research-fanout", business: "research-fanout",
};
export const workloadFor = (taskType: string): Scenario => findScenario(Object.hasOwn(WORKLOAD, taskType) ? WORKLOAD[taskType] : "quick-fix");

export const MAX_VERIFY_DIFFICULTY = 0.95;

export function promptScenario(base: Scenario, id: string, title: string, prompt: string, open = 0, penalty = 0): Scenario {
  return {
    ...base, id, title, prompt, promptTokens: estimateTokens(prompt), setup: {},
    verifyDifficulty: penalty > 0 ? Math.min(MAX_VERIFY_DIFFICULTY, base.verifyDifficulty + open * penalty) : base.verifyDifficulty,
  };
}

/** The two scenarios that "Send to simulator" adds next to the built-in ones. */
export function promptScenarios(i: Pick<CompareInput, "initial" | "spec" | "prompt" | "scenario" | "ambiguityPenalty">): [Scenario, Scenario] {
  return [
    promptScenario(i.scenario, "citripio-a", "A · Original prompt", i.spec.originalInput, openQuestions(i.initial).length, i.ambiguityPenalty),
    promptScenario(i.scenario, "citripio-b", "B · Compiled prompt", i.prompt.markdown, openQuestions(i.spec).length, i.ambiguityPenalty),
  ];
}

/** Work done again: failed checks and repeated failing actions. */
const RETRY = /^(?:verifying\|fail\||(?:observing|verifying)\|repeat_detected\||looping\|spin\|)/;

interface Averages {
  success: number; peak: number; transitions: number; retries: number; cost: number; time: number;
}

function simulate(i: CompareInput, scenario: Scenario): Averages {
  const sum: Averages = { success: 0, peak: 0, transitions: 0, retries: 0, cost: 0, time: 0 };
  for (const seed of i.seeds) {
    const sim = new Simulation({ scenario, orchestratorModel: i.model, subagentModel: i.subagentModel, loadout: i.loadout, settings: i.settings, seed });
    sim.runToEnd();
    if (sim.status === "success") sum.success++;
    sum.peak += sim.root.peakTokens;
    sum.cost += sim.totals().cost;
    sum.time += sim.t;
    for (const agent of sim.agents) {
      for (const [key, n] of Object.entries(agent.transitions)) {
        sum.transitions += n;
        if (RETRY.test(key)) sum.retries += n;
      }
    }
  }
  const n = Math.max(1, i.seeds.length);
  for (const k of Object.keys(sum) as (keyof Averages)[]) sum[k] /= n;
  return sum;
}

export function comparePrompts(i: CompareInput): Metric[] {
  const [sa, sb] = promptScenarios(i);
  const a = simulate(i, sa);
  const b = simulate(i, sb);
  const original = i.spec.originalInput;
  const kept = (text: string) => i.spec.acceptanceCriteria.filter((c) => coverage(c, text) >= KEEP_THRESHOLD).length;
  const openAmbiguities = (s: IntentSpecification) => s.ambiguities.filter((x) => x.resolution === "open").length;
  const m = (id: string, origin: MetricOrigin, unit: MetricUnit, va: number | null, vb: number | null, of?: number): Metric =>
    ({ id, origin, unit, a: va, b: vb, ...(of === undefined ? {} : { of }) });
  const criteria = i.spec.acceptanceCriteria.length;
  return [
    m("clarifications", "deterministic", "count", openQuestions(i.initial).length, openQuestions(i.spec).length),
    m("ambiguities", "deterministic", "count", openAmbiguities(i.initial), openAmbiguities(i.spec)),
    m("assumptions", "deterministic", "count", i.initial.assumptions.length, i.spec.assumptions.filter((x) => !x.confirmed).length),
    criteria ? m("criteria", "deterministic", "count", kept(original), kept(i.prompt.markdown), criteria) : m("criteria", "deterministic", "count", null, null),
    m("promptTokens", "estimate", "tokens", sa.promptTokens!, sb.promptTokens!),
    m("contextPeak", "simulated", "tokens", a.peak, b.peak),
    m("transitions", "simulated", "count", a.transitions, b.transitions),
    m("retries", "simulated", "count", a.retries, b.retries),
    m("cost", "simulated", "usd", a.cost, b.cost),
    m("time", "simulated", "seconds", a.time, b.time),
    m("success", "simulated", "ratio", a.success, b.success),
    m("realQuality", "measured", "ratio", null, null),
  ];
}
