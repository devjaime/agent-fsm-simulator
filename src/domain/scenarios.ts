import type { HarnessSettings, Hooks, Loadout } from "./catalog";

export interface Scenario {
  id: string;
  title: string;
  prompt: string;
  /** Size of the instruction itself, in tokens. Omitted = too small to matter (the built-in scenarios). */
  promptTokens?: number;
  /** Units of work required to finish. */
  workUnits: number;
  /** How many independent pieces the work splits into (1 = not parallelizable). */
  parallel: number;
  /** Typical tool result size, tokens. */
  result: { min: number; max: number };
  /** Occasional huge tool results (logs, web pages, big files). */
  big: { chance: number; min: number; max: number };
  /** Extra failure probability per tool call. */
  toolDifficulty: number;
  /** Probability verification finds a real bug. */
  verifyDifficulty: number;
  /** Probability a final check fails for reasons unrelated to the code (flaky test). */
  flakiness: number;
  loadoutOverride?: Partial<Omit<Loadout, "hooks">>;
  /** Naive starting harness the player has to fix (applied when the scenario is selected). */
  setup: { settings?: Partial<HarnessSettings>; hooks?: Partial<Hooks> };
  challenge: { maxCost: number; maxTime: number };
  lesson: string;
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "quick-fix",
    setup: { settings: { delegation: "always" } },
    title: "Quick fix",
    prompt: "Fix the off-by-one bug in pagination.ts",
    workUnits: 4, parallel: 1,
    result: { min: 800, max: 3_000 }, big: { chance: 0, min: 0, max: 0 },
    toolDifficulty: 0.05, verifyDifficulty: 0.15, flakiness: 0,
    challenge: { maxCost: 0.5, maxTime: 240 },
    lesson: "Small, understood tasks do not need subagents: a delegation brief + a cold start cost more than just doing it. Try delegation = always and compare the cost.",
  },
  {
    id: "feature-multi",
    setup: { settings: { delegation: "never" } },
    title: "Multi-module feature",
    prompt: "Add CSV export to reports, API, CLI and docs",
    workUnits: 18, parallel: 3,
    result: { min: 2_000, max: 9_000 }, big: { chance: 0.05, min: 20_000, max: 40_000 },
    toolDifficulty: 0.12, verifyDifficulty: 0.3, flakiness: 0,
    challenge: { maxCost: 2, maxTime: 400 },
    lesson: "Independent units with disjoint files parallelize well: the orchestrator only receives summaries, so its context stays thin while subagents burn theirs.",
  },
  {
    id: "research-fanout",
    setup: { settings: { delegation: "never" } },
    title: "Research fan-out",
    prompt: "Compare 8 state-management libraries and recommend one",
    workUnits: 24, parallel: 4,
    result: { min: 6_000, max: 18_000 }, big: { chance: 0.15, min: 30_000, max: 60_000 },
    toolDifficulty: 0.1, verifyDifficulty: 0.1, flakiness: 0,
    challenge: { maxCost: 4.5, maxTime: 450 },
    lesson: "Reading-heavy work is the classic case for subagents: web pages land in THEIR context, and only a ~2k summary travels up. Set delegation = never and watch the orchestrator's fill line climb.",
  },
  {
    id: "log-bomb",
    setup: { settings: { delegation: "never", autoCompact: false } },
    title: "Log bomb",
    prompt: "Find why prod crashed — here is the 400k-token log",
    workUnits: 8, parallel: 2,
    result: { min: 3_000, max: 10_000 }, big: { chance: 0.35, min: 90_000, max: 260_000 },
    toolDifficulty: 0.12, verifyDifficulty: 0.2, flakiness: 0,
    challenge: { maxCost: 4.5, maxTime: 300 },
    lesson: "One huge tool result can end a run. Small windows overflow; big windows survive but every later turn re-reads (and pays for) that log. Compaction, delegation and grepping instead of reading whole files are the fixes.",
  },
  {
    id: "flaky-loop",
    setup: { settings: { autoRetryLoop: true }, hooks: { loopGuard: false } },
    title: "Flaky loop trap",
    prompt: "Make the CI green (one test is flaky)",
    workUnits: 6, parallel: 1,
    result: { min: 1_500, max: 6_000 }, big: { chance: 0, min: 0, max: 0 },
    toolDifficulty: 0.08, verifyDifficulty: 0.2, flakiness: 0.7,
    challenge: { maxCost: 1.2, maxTime: 350 },
    lesson: "Without a loop guard, models retry the same failing fix and burn context + money. A Stop/PostToolUse hook that detects repetition forces a strategy change (quarantine the flaky test).",
  },
  {
    id: "mcp-overload",
    setup: { settings: { toolSearch: false } },
    title: "MCP overload",
    prompt: "Rename a config key (with 30 MCP servers installed)",
    workUnits: 8, parallel: 2,
    result: { min: 1_000, max: 5_000 }, big: { chance: 0, min: 0, max: 0 },
    toolDifficulty: 0.08, verifyDifficulty: 0.15, flakiness: 0,
    loadoutOverride: { mcpServers: 30 },
    challenge: { maxCost: 1.2, maxTime: 280 },
    lesson: "30 MCP servers ≈ 240 tool schemas ≈ 130k tokens re-sent EVERY turn, and too many tools confuse tool selection. Turn on tool search (deferred loading) and compare.",
  },
  {
    id: "marathon",
    setup: { settings: { delegation: "never", autoCompact: false } },
    title: "Migration marathon",
    prompt: "Migrate 120 files from callbacks to async/await",
    workUnits: 60, parallel: 6,
    result: { min: 3_000, max: 12_000 }, big: { chance: 0.08, min: 25_000, max: 50_000 },
    toolDifficulty: 0.1, verifyDifficulty: 0.35, flakiness: 0.05,
    challenge: { maxCost: 9, maxTime: 800 },
    lesson: "Long-horizon work needs all the tools together: delegation to keep the main thread thin, compaction for the long tail, and a turn limit that is not hit by a single agent doing everything.",
  },
];

export function findScenario(id: string): Scenario {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown scenario: ${id}`);
  return s;
}

/** Apply a scenario's naive starting harness on top of the given loadout/settings. */
export function applySetup(sc: Scenario, loadout: Loadout, settings: HarnessSettings): { loadout: Loadout; settings: HarnessSettings } {
  return {
    loadout: { ...loadout, ...sc.loadoutOverride, hooks: { ...loadout.hooks, ...sc.setup.hooks } },
    settings: { ...settings, ...sc.setup.settings },
  };
}
