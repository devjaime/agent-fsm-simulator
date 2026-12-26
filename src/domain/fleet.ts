import { startupTokens, TOKENS, visibleToolCount, type HarnessSettings, type Hooks, type Loadout } from "./catalog";
import { fmtK, pct, type EventKind, type FailReason, type Params, type RunStatus, type SimEvent } from "./engine";
import { nextState, TERMINAL, transitionKey, type AgentEvent, type AgentState } from "./fsm";
import { stepOdds, think, type Thinker } from "./loop";
import { requestCost, type ModelProfile } from "./models";
import { createRng, type Rng } from "./rng";

/**
 * Fleet mode: hundreds to ~1000 delegated agents fed from a task table (a simulated
 * database). Every claimed task gets a fresh agent that runs the shared agent FSM; the
 * task rows have their own declared state machine. Dispatching is done either by code
 * (a queue) or by an LLM orchestrator that has to read every report.
 */

// ------------------------------------------------------------------ task table FSM

export type TaskStatus = "pending" | "claimed" | "checking" | "merged" | "reverted" | "dead";
export type TaskEvent = "claim" | "submit" | "retry" | "give_up" | "lease_expired" | "pass" | "reject" | "revert";

export const TASK_STATUSES: readonly TaskStatus[] = ["pending", "claimed", "checking", "merged", "reverted", "dead"];

export const TASK_TRANSITIONS: readonly { from: TaskStatus; event: TaskEvent; to: TaskStatus }[] = [
  { from: "pending", event: "claim", to: "claimed" },
  { from: "claimed", event: "submit", to: "checking" },
  { from: "claimed", event: "retry", to: "pending" },
  { from: "claimed", event: "lease_expired", to: "pending" },
  { from: "claimed", event: "give_up", to: "dead" },
  { from: "checking", event: "pass", to: "merged" },
  { from: "checking", event: "reject", to: "pending" },
  { from: "checking", event: "give_up", to: "dead" },
  { from: "merged", event: "revert", to: "reverted" },
];

export function nextTaskStatus(from: TaskStatus, event: TaskEvent): TaskStatus | null {
  return TASK_TRANSITIONS.find((t) => t.from === from && t.event === event)?.to ?? null;
}

export const TERMINAL_TASK: ReadonlySet<TaskStatus> = new Set(["merged", "reverted", "dead"]);

// ------------------------------------------------------------------ scenarios & settings

export type Dispatcher = "queue" | "llm";
export type ChecksGate = "none" | "prose" | "lint";

export interface FleetSettings {
  dispatcher: Dispatcher;
  /** Max agents running at once. */
  concurrency: number;
  /** SELECT … FOR UPDATE SKIP LOCKED (true) vs read-then-update (false: races → duplicate work). */
  atomicClaim: boolean;
  /** Requeue a claimed task when its agent stops heartbeating. */
  leaseTimeout: boolean;
  /** Attempts per task before it goes to the dead-letter state (99 ≈ unlimited). */
  maxAttempts: number;
  /** Exponential backoff with jitter on HTTP 429 (false: retry immediately). */
  backoff: boolean;
  /** How the recurring mistake is handled: nothing, a prose rule in every prompt, or a lint rule. */
  checks: ChecksGate;
  /** CI tests run before a PR merges. */
  ciTests: boolean;
  /** Turn cap for each task agent. */
  agentMaxTurns: number;
  budgetUsd: number;
}

export interface FleetScenario {
  kind: "fleet";
  id: string;
  title: string;
  prompt: string;
  lesson: string;
  tasks: number;
  /** Work units per task. */
  work: { min: number; max: number };
  result: { min: number; max: number };
  toolDifficulty: number;
  /** Chance an attempt makes the scenario's recurring, lintable mistake. */
  mistakeRate: number;
  /** Chance an attempt ships some other bug (only tests can catch it). */
  bugRate: number;
  /** Tasks that can never pass (bad input, flaky env). */
  poisonRate: number;
  /** Chance an agent process dies silently mid-task. */
  crashRate: number;
  /** Provider input-tokens-per-minute limit shared by the whole fleet. */
  rateLimitTpm: number;
  setup: { fleet?: Partial<FleetSettings>; settings?: Partial<HarnessSettings>; hooks?: Partial<Hooks> };
  challenge: { maxCost: number; maxTime: number; minDelivered: number; maxRevertRate: number };
}

export function defaultFleetSettings(): FleetSettings {
  return {
    dispatcher: "queue", concurrency: 50, atomicClaim: true, leaseTimeout: true, maxAttempts: 3,
    backoff: true, checks: "lint", ciTests: true, agentMaxTurns: 30, budgetUsd: 200,
  };
}

export const FLEET_SCENARIOS: readonly FleetScenario[] = [
  {
    kind: "fleet",
    id: "release-fuzz",
    title: "Release fuzz swarm",
    prompt: "On every release, fuzz 300 feature areas and open a fix PR for each bug found",
    lesson: "Auto-merging agent PRs is only safe behind deterministic checks. Without lint + CI, bugs merge and come back as reverts; with them, the agent gets the failure and fixes it before merging. (Inspired by the release-triggered fuzzing agents in Lauren Tan's talk “All Code Is Slop (Except Mine)”.)",
    tasks: 300, work: { min: 2, max: 4 }, result: { min: 2_000, max: 8_000 }, toolDifficulty: 0.1,
    mistakeRate: 0.12, bugRate: 0.18, poisonRate: 0.02, crashRate: 0.01, rateLimitTpm: 8_000_000,
    setup: { fleet: { checks: "none", ciTests: false, concurrency: 100 } },
    challenge: { maxCost: 60, maxTime: 1_400, minDelivered: 0.85, maxRevertRate: 0.05 },
  },
  {
    kind: "fleet",
    id: "one-check",
    title: "One correction, one check",
    prompt: "200 UI tasks; agents keep putting useEffect in product code",
    lesson: "A rule written in prose costs tokens in every agent's context and only lowers the odds. A lint rule catches the mistake every time, and its diagnostic teaches the retry. Turn each repeated review comment into a check. (Idea from Lauren Tan's “one correction, one check”.)",
    tasks: 200, work: { min: 2, max: 3 }, result: { min: 1_500, max: 6_000 }, toolDifficulty: 0.08,
    mistakeRate: 0.35, bugRate: 0.05, poisonRate: 0, crashRate: 0, rateLimitTpm: 8_000_000,
    setup: { fleet: { checks: "prose", ciTests: true, concurrency: 50 } },
    challenge: { maxCost: 30, maxTime: 900, minDelivered: 0.9, maxRevertRate: 0.02 },
  },
  {
    kind: "fleet",
    id: "db-1000",
    title: "1000 tasks in the database",
    prompt: "A table with 1000 tickets; one agent per row, results written back",
    lesson: "At this scale the orchestrator is code, not a context window: a queue with atomic claims, leases, capped retries and backoff. An LLM dispatcher has to read every report, racy claims duplicate work, crashed agents strand rows, poison rows retry forever and 429 storms get the whole fleet blocked.",
    tasks: 1_000, work: { min: 1, max: 3 }, result: { min: 1_500, max: 6_000 }, toolDifficulty: 0.08,
    mistakeRate: 0.05, bugRate: 0.06, poisonRate: 0.01, crashRate: 0.03, rateLimitTpm: 4_000_000,
    setup: {
      fleet: {
        dispatcher: "llm", atomicClaim: false, leaseTimeout: false, maxAttempts: 99, backoff: false,
        checks: "none", ciTests: true, concurrency: 200,
      },
    },
    challenge: { maxCost: 150, maxTime: 2_400, minDelivered: 0.95, maxRevertRate: 0.03 },
  },
];

export function findFleetScenario(id: string): FleetScenario {
  const s = FLEET_SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown fleet scenario: ${id}`);
  return s;
}

export function isFleetScenario(id: string): boolean {
  return FLEET_SCENARIOS.some((x) => x.id === id);
}

export function applyFleetSetup(sc: FleetScenario, loadout: Loadout, settings: HarnessSettings, fleet: FleetSettings) {
  return {
    loadout: { ...loadout, hooks: { ...loadout.hooks, ...sc.setup.hooks } },
    settings: { ...settings, ...sc.setup.settings },
    fleet: { ...fleet, ...sc.setup.fleet },
  };
}

// ------------------------------------------------------------------ runtime types

export interface TaskRow {
  id: number;
  status: TaskStatus;
  attempts: number;
  work: number;
  poison: boolean;
  /** The last rejection came from a lint rule: its diagnostic is in the next brief. */
  lintFeedback: boolean;
  agentIds: string[];
  live: number;
  leaseUntil: number;
  checkUntil: number;
  submitted: { mistake: boolean; bug: boolean } | null;
  revertAt: number | null;
  cost: number;
  history: { t: number; from: TaskStatus; event: TaskEvent; to: TaskStatus }[];
}

export interface FleetAgent extends Thinker {
  id: string;
  name: string;
  role: "dispatcher" | "worker";
  taskId: number;
  state: AgentState;
  busy: number;
  ctxBase: number;
  ctxHistory: number;
  lastCtx: number;
  peakTokens: number;
  workTotal: number;
  workDone: number;
  turns: number;
  repeatCount: number;
  verifyFails: number;
  loopTurns: number;
  loops: number;
  compactions: number;
  tokensIn: number;
  tokensOut: number;
  cachedIn: number;
  cost: number;
  mistake: boolean;
  bug: boolean;
  duplicate: boolean;
  crashAt: number | null;
  /** Consecutive 429s, for exponential backoff. */
  throttled: number;
  pendingOut: number;
  pendingResult: { ok: boolean; tokens: number } | null;
  pendingBatch: number;
  transitions: Record<string, number>;
  lastTransition: { from: AgentState; event: AgentEvent; to: AgentState; t: number } | null;
  failReason: FailReason | null;
  spawnT: number;
  endT: number | null;
}

export interface FleetConfig {
  scenario: FleetScenario;
  dispatcherModel: ModelProfile;
  workerModel: ModelProfile;
  loadout: Loadout;
  settings: HarnessSettings;
  fleet: FleetSettings;
  seed: number;
}

export interface FleetSample {
  t: number;
  counts: Record<TaskStatus, number>;
  live: number;
  cost: number;
  rateLimited: number;
}

export interface FleetTotals {
  cost: number;
  tokensIn: number;
  cachedIn: number;
  tokensOut: number;
  agents: number;
  live: number;
  merged: number;
  reverted: number;
  dead: number;
  pending: number;
  claimed: number;
  checking: number;
  delivered: number;
  revertRate: number;
  duplicates: number;
  wastedCost: number;
  crashes: number;
  leaseExpired: number;
  orphaned: number;
  rateLimited: number;
  blockedSeconds: number;
  rejectedLint: number;
  rejectedCi: number;
  escapedMistakes: number;
  progress: number;
}

const MAX_EVENTS = 800;
const MAX_SAMPLES = 1_200;
const SAMPLE_EVERY = 5;
const LEASE_SECONDS = 90;
const LLM_BATCH = 10;
const REPORT_TOKENS = 600;
const BRIEF_TOKENS = 250;
const PROSE_RULE_TOKENS = 2_500;
const LINT_FEEDBACK_TOKENS = 800;
const BLOCK_WINDOW = 10;
const BLOCK_THRESHOLD = 60;
const BLOCK_SECONDS = 30;
const TIME_CAP_FACTOR = 4;

// ------------------------------------------------------------------ simulation

export class FleetSimulation {
  readonly kind = "fleet" as const;
  readonly cfg: FleetConfig;
  readonly tasks: TaskRow[] = [];
  readonly agents: FleetAgent[] = [];
  readonly events: SimEvent[] = [];
  readonly samples: FleetSample[] = [];
  readonly dispatcher: FleetAgent | null = null;
  t = 0;
  status: RunStatus = "ready";
  failReason: FailReason | null = null;

  private readonly rng: Rng;
  private readonly byId = new Map<string, FleetAgent>();
  private readonly queue: number[] = [];
  private live: FleetAgent[] = [];
  private readonly orphans = new Set<number>();
  private readonly checking = new Set<number>();
  private readonly reverts: number[] = [];
  private readonly counts: Record<TaskStatus, number> = { pending: 0, claimed: 0, checking: 0, merged: 0, reverted: 0, dead: 0 };
  private readonly workerBase: number;
  private readonly toolFactor: number;
  private bucket: number;
  /** 429s per second over the last BLOCK_WINDOW seconds (ring buffer) and their sum. */
  private readonly slots429 = new Array<number>(BLOCK_WINDOW).fill(0);
  private window429 = 0;
  private blockedUntil = 0;
  private lastRateLog = -100;
  private agentSeq = 1;
  private stats = {
    duplicates: 0, wastedCost: 0, crashes: 0, leaseExpired: 0, rateLimited: 0, blockedSeconds: 0,
    rejectedLint: 0, rejectedCi: 0, escapedMistakes: 0, inboxTotal: 0,
  };
  /** Running total, so the per-tick budget check does not walk every agent. */
  private cost = 0;
  /** Reports waiting for the LLM dispatcher to read them. */
  private inbox = 0;

  constructor(cfg: FleetConfig) {
    this.cfg = cfg;
    this.rng = createRng(cfg.seed);
    const sc = cfg.scenario;
    for (let i = 0; i < sc.tasks; i++) {
      this.tasks.push({
        id: i + 1, status: "pending", attempts: 0, work: this.rng.int(sc.work.min, sc.work.max),
        poison: this.rng.chance(sc.poisonRate), lintFeedback: false, agentIds: [], live: 0, leaseUntil: 0,
        checkUntil: 0, submitted: null, revertAt: null, cost: 0, history: [],
      });
      this.queue.push(i);
    }
    this.counts.pending = sc.tasks;
    this.workerBase = startupTokens(cfg.loadout, cfg.settings, "subagent").total + (cfg.fleet.checks === "prose" ? PROSE_RULE_TOKENS : 0);
    const tools = visibleToolCount(cfg.loadout, cfg.settings);
    const cap = cfg.workerModel.toolCapacity;
    this.toolFactor = tools <= cap ? 1 : Math.max(0.6, 1 - (0.35 * (tools - cap)) / cap);
    this.bucket = this.tpmPerSecond() * 3;
    if (cfg.fleet.dispatcher === "llm") {
      const d = this.makeAgent("dispatcher", cfg.dispatcherModel, -1, 0);
      d.ctxBase = startupTokens(cfg.loadout, cfg.settings, "orchestrator").total;
      (this as { dispatcher: FleetAgent | null }).dispatcher = d;
    }
  }

  agent(id: string): FleetAgent | undefined {
    return this.byId.get(id);
  }

  task(id: number): TaskRow | undefined {
    return this.tasks[id - 1];
  }

  ctx(a: FleetAgent): number {
    return a.ctxBase + a.ctxHistory;
  }

  totals(): FleetTotals {
    let cost = 0, tokensIn = 0, cachedIn = 0, tokensOut = 0;
    for (const a of this.agents) {
      cost += a.cost; tokensIn += a.tokensIn; cachedIn += a.cachedIn; tokensOut += a.tokensOut;
    }
    const c = this.counts;
    const n = this.tasks.length;
    const shipped = c.merged + c.reverted;
    return {
      cost, tokensIn, cachedIn, tokensOut,
      agents: this.agents.filter((a) => a.role === "worker").length,
      live: this.live.length,
      merged: c.merged, reverted: c.reverted, dead: c.dead, pending: c.pending, claimed: c.claimed, checking: c.checking,
      delivered: n ? c.merged / n : 1,
      revertRate: shipped ? c.reverted / shipped : 0,
      duplicates: this.stats.duplicates, wastedCost: this.stats.wastedCost, crashes: this.stats.crashes,
      leaseExpired: this.stats.leaseExpired, orphaned: this.orphans.size,
      rateLimited: this.stats.rateLimited, blockedSeconds: this.stats.blockedSeconds,
      rejectedLint: this.stats.rejectedLint, rejectedCi: this.stats.rejectedCi, escapedMistakes: this.stats.escapedMistakes,
      progress: n ? (c.merged + c.reverted + c.dead) / n : 1,
    };
  }

  /** Advance the world by one simulated second. */
  step(): void {
    if (this.status === "ready") {
      this.status = "running";
      this.log("info", "fleet_start", { n: this.tasks.length, scenario: this.cfg.scenario.id }, "fleet", "fleet");
      if (this.dispatcher) this.transition(this.dispatcher, "start");
    }
    if (this.status !== "running") return;
    this.t++;
    this.refillBucket();

    if (this.cfg.fleet.dispatcher === "queue") this.dispatchFromQueue(this.freeSlots());
    else this.tickAgent(this.dispatcher!);

    for (const a of this.live) {
      if (this.status !== "running") break;
      if (a.crashAt !== null && this.t >= a.crashAt) {
        this.stats.crashes++;
        this.fail(a, "abort", { code: "crashed", params: {} });
        continue;
      }
      this.tickAgent(a);
    }
    if (this.live.some((a) => TERMINAL.has(a.state))) this.live = this.live.filter((a) => !TERMINAL.has(a.state));

    this.tickChecks();
    this.tickLeases();
    this.tickReverts();

    if (this.status === "running" && this.cost > this.cfg.fleet.budgetUsd) {
      this.endRun({ code: "budget", params: { usd: this.cfg.fleet.budgetUsd } });
    }
    if (this.status === "running" && this.t >= this.timeCap()) this.endRun({ code: "time_limit", params: {} });
    if (this.status === "running") this.checkFinished();
    if (this.t % SAMPLE_EVERY === 0 || this.status !== "running") this.sample(this.cost);
  }

  /** A run that has not finished by 4× the time goal is stopped (e.g. a 429 storm that never settles). */
  timeCap(): number {
    return this.cfg.scenario.challenge.maxTime * TIME_CAP_FACTOR;
  }

  runToEnd(): void {
    while (this.status === "ready" || this.status === "running") this.step();
  }

  // ---------------------------------------------------------------- dispatching

  private freeSlots(): number {
    return Math.max(0, this.cfg.fleet.concurrency - this.live.length);
  }

  /** Claim up to `n` tasks and start one agent per claim. Returns how many agents started. */
  private dispatchFromQueue(n: number): number {
    let started = 0;
    const f = this.cfg.fleet;
    for (let i = 0; i < n; i++) {
      // Read-then-update without a lock: under load, two workers can grab the same row.
      const raceP = f.atomicClaim ? 0 : 0.35 * Math.min(1, this.live.length / 200);
      if (raceP > 0 && this.counts.claimed > 0 && this.rng.chance(raceP)) {
        const victim = this.randomClaimedTask();
        if (victim) {
          this.startAgent(victim, true);
          started++;
          continue;
        }
      }
      const idx = this.queue.shift();
      if (idx === undefined) break;
      const task = this.tasks[idx];
      task.attempts++;
      this.setTask(task, "claim");
      this.startAgent(task, false);
      started++;
    }
    return started;
  }

  private randomClaimedTask(): TaskRow | null {
    const candidates = this.live.filter((a) => a.role === "worker" && !a.duplicate);
    if (!candidates.length) return null;
    const task = this.tasks[candidates[this.rng.int(0, candidates.length - 1)].taskId - 1];
    return task.status === "claimed" ? task : null;
  }

  private startAgent(task: TaskRow, duplicate: boolean): void {
    const sc = this.cfg.scenario;
    const m = this.cfg.workerModel;
    const a = this.makeAgent("worker", m, task.id, task.work);
    a.duplicate = duplicate;
    a.ctxHistory = TOKENS.brief + (task.lintFeedback ? LINT_FEEDBACK_TOKENS : 0);
    const weakness = 1 + Math.max(0, 0.95 - m.reliability) * 4;
    const proseCut = this.cfg.fleet.checks === "prose" ? 0.55 : 1;
    const taught = task.lintFeedback ? 0.15 : 1;
    a.mistake = this.rng.chance(Math.min(0.95, sc.mistakeRate * weakness * proseCut * taught));
    a.bug = this.rng.chance(Math.min(0.95, sc.bugRate * weakness));
    a.crashAt = this.rng.chance(sc.crashRate) ? this.t + this.rng.int(5, 120) : null;
    task.agentIds.push(a.id);
    task.live++;
    this.orphans.delete(task.id - 1);
    this.live.push(a);
    if (duplicate) this.log("warn", "duplicate_claim", { task: task.id }, a.id, `#${task.id}`);
    this.transition(a, "start");
  }

  private makeAgent(role: FleetAgent["role"], model: ModelProfile, taskId: number, work: number): FleetAgent {
    const a: FleetAgent = {
      id: role === "dispatcher" ? "dispatcher" : `w-${this.agentSeq++}`,
      name: role === "dispatcher" ? "dispatcher" : `#${taskId}`,
      role, taskId, model, state: "idle", busy: 0,
      ctxBase: this.workerBase, ctxHistory: 0, lastCtx: 0, peakTokens: 0,
      workTotal: work, workDone: 0, turns: 0, repeatCount: 0, verifyFails: 0, loopTurns: 0, loops: 0, compactions: 0,
      tokensIn: 0, tokensOut: 0, cachedIn: 0, cost: 0,
      mistake: false, bug: false, duplicate: false, crashAt: null, throttled: 0,
      deepThink: false, marathons: 0, pendingOut: 0, pendingResult: null, pendingBatch: 0,
      transitions: {}, lastTransition: null, failReason: null, spawnT: this.t, endT: null,
    };
    this.agents.push(a);
    this.byId.set(a.id, a);
    return a;
  }

  // ---------------------------------------------------------------- agent FSM

  private transition(a: FleetAgent, event: AgentEvent): void {
    const to = nextState(a.state, event);
    if (!to) throw new Error(`Invalid transition: ${a.state} --${event}-->`);
    const key = transitionKey(a.state, event, to);
    a.transitions[key] = (a.transitions[key] ?? 0) + 1;
    a.lastTransition = { from: a.state, event, to, t: this.t };
    a.state = to;
    this.enter(a);
  }

  private fail(a: FleetAgent, event: AgentEvent, reason: FailReason): void {
    if (TERMINAL.has(a.state)) return;
    a.failReason = reason;
    if (reason.code === "crashed") this.log("error", "agent_crashed", { task: a.taskId }, a.id, a.name);
    this.transition(a, event);
  }

  private duration(a: FleetAgent, out: number): number {
    return Math.max(1, Math.ceil(a.model.latency + out / a.model.speed));
  }

  private enter(a: FleetAgent): void {
    const r = this.rng;
    switch (a.state) {
      case "planning":
        a.pendingOut = think(a, a.role === "dispatcher" ? 300 : r.int(300, 900), r);
        a.busy = this.duration(a, a.pendingOut);
        break;
      case "tool_call":
        a.pendingResult = { ok: r.chance(this.successProb(a)), tokens: r.int(this.cfg.scenario.result.min, this.cfg.scenario.result.max) };
        a.busy = r.int(2, 6) + (this.cfg.loadout.hooks.safetyGuard ? 1 : 0);
        break;
      case "observing":
      case "waiting":
        a.busy = 1;
        break;
      case "delegating":
        a.pendingOut = BRIEF_TOKENS * a.pendingBatch;
        a.busy = this.duration(a, a.pendingOut);
        break;
      case "compacting":
        a.busy = 2 + this.duration(a, 2_500);
        break;
      case "verifying":
        a.busy = r.int(4, 10);
        break;
      case "looping":
        a.busy = r.int(3, 8);
        break;
      case "done":
      case "failed":
        a.busy = 0;
        a.endT = this.t;
        if (a.role === "worker") this.onWorkerEnd(a);
        break;
      case "idle":
        break;
    }
  }

  private tickAgent(a: FleetAgent): void {
    if (TERMINAL.has(a.state) || a.state === "idle") return;
    a.busy--;
    if (a.busy > 0) return;
    switch (a.state) {
      case "planning": return a.role === "dispatcher" ? this.dispatcherPlan(a) : this.workerPlan(a);
      case "tool_call": return this.transition(a, "result");
      case "observing": return this.workerObserve(a);
      case "verifying": return this.workerVerify(a);
      case "looping": return this.workerLoop(a);
      case "delegating": return this.dispatcherDelegate(a);
      case "waiting": return this.dispatcherWait(a);
      case "compacting": return this.compact(a);
      default: return;
    }
  }

  private successProb(a: FleetAgent): number {
    const base = stepOdds(a.model, Math.min(0.99, a.model.reliability), this.cfg.scenario.toolDifficulty, a.deepThink);
    return Math.min(0.99, Math.max(0.05, base * this.toolFactor));
  }

  private workerPlan(a: FleetAgent): void {
    if (!this.callModel(a, a.pendingOut)) return;
    if (this.workerGuard(a)) return;
    if (a.workDone >= a.workTotal) return this.transition(a, "verify");
    this.transition(a, "act");
  }

  private workerObserve(a: FleetAgent): void {
    const res = a.pendingResult ?? { ok: false, tokens: 0 };
    a.pendingResult = null;
    a.ctxHistory += res.tokens;
    if (res.ok) {
      a.workDone++;
      a.repeatCount = 0;
    } else a.repeatCount++;
    this.touch(a);
    if (this.workerGuard(a)) return;
    if (a.repeatCount >= 3 || (a.repeatCount >= 2 && this.rng.chance(a.model.loopTendency * 2))) {
      a.loops++;
      return this.transition(a, "repeat_detected");
    }
    this.transition(a, "continue");
  }

  private workerVerify(a: FleetAgent): void {
    const task = this.tasks[a.taskId - 1];
    // Local checks: poison rows never pass; otherwise an occasional red run sends the agent back.
    const red = task.poison || this.rng.chance(0.1);
    if (!red) {
      a.ctxHistory += 400;
      return this.transition(a, "pass");
    }
    a.ctxHistory += this.rng.int(1_000, 3_000);
    a.verifyFails++;
    a.workDone = Math.max(0, a.workDone - 1);
    this.touch(a);
    if (this.workerGuard(a)) return;
    if (a.verifyFails >= 3) {
      a.loops++;
      return this.transition(a, "repeat_detected");
    }
    this.transition(a, "fail");
  }

  private workerLoop(a: FleetAgent): void {
    if (!this.callModel(a, this.rng.int(200, 600))) return;
    a.ctxHistory += this.rng.int(1_000, 3_000);
    a.loopTurns++;
    this.touch(a);
    if (this.workerGuard(a)) return;
    if (this.cfg.loadout.hooks.loopGuard && a.loopTurns >= 2) {
      this.resetLoop(a);
      return this.transition(a, "guard_break");
    }
    if (this.rng.chance(0.1 * Math.max(0.05, 1 - 3.5 * a.model.loopTendency))) {
      this.resetLoop(a);
      return this.transition(a, "self_escape");
    }
    this.transition(a, "spin");
  }

  private resetLoop(a: FleetAgent): void {
    a.loopTurns = 0;
    a.repeatCount = 0;
    a.verifyFails = 0;
  }

  /** Turn cap and context overflow for a task agent. Returns true if it moved the agent. */
  private workerGuard(a: FleetAgent): boolean {
    if (a.turns >= this.cfg.fleet.agentMaxTurns) {
      this.fail(a, "turn_limit", { code: "turn_limit", params: { n: this.cfg.fleet.agentMaxTurns } });
      return true;
    }
    if (this.ctx(a) > a.model.contextWindow) {
      this.fail(a, "overflow", { code: "overflow", params: { tokens: fmtK(this.ctx(a)), window: fmtK(a.model.contextWindow) } });
      return true;
    }
    return false;
  }

  private onWorkerEnd(a: FleetAgent): void {
    const task = this.tasks[a.taskId - 1];
    task.live--;
    task.cost += a.cost;
    if (a.duplicate || task.status !== "claimed") {
      // Someone else already handled this row: the whole run was wasted work.
      if (a.state === "done" || a.duplicate) {
        this.stats.duplicates++;
        this.stats.wastedCost += a.cost;
        this.log("warn", "duplicate_wasted", { task: task.id, usd: a.cost.toFixed(2) }, a.id, a.name);
      }
      if (task.status === "claimed" && task.live === 0) this.orphan(task);
      return;
    }
    if (a.state === "done") {
      task.submitted = { mistake: a.mistake, bug: a.bug };
      task.checkUntil = this.t + 1 + (this.cfg.fleet.checks === "lint" ? 5 : 0) + (this.cfg.fleet.ciTests ? 45 : 0);
      this.setTask(task, "submit");
      this.checking.add(task.id - 1);
      this.inbox++;
      return;
    }
    if (a.failReason?.code === "crashed") {
      // A silent death: nobody tells the table. Only a lease brings the row back.
      if (task.live === 0) this.orphan(task);
      return;
    }
    // The harness saw the agent give up (turn limit / overflow): retry or dead-letter now.
    if (task.live === 0) this.requeue(task, "retry");
    this.inbox++;
  }

  private orphan(task: TaskRow): void {
    task.leaseUntil = this.t + LEASE_SECONDS;
    this.orphans.add(task.id - 1);
  }

  /** Put a task back in the queue, or bury it in the dead-letter state when out of attempts. */
  private requeue(task: TaskRow, event: "retry" | "reject" | "lease_expired"): void {
    if (task.attempts >= this.cfg.fleet.maxAttempts) {
      this.setTask(task, "give_up");
      this.log("error", "dead_letter", { task: task.id, n: task.attempts }, `task-${task.id}`, `#${task.id}`);
      return;
    }
    this.setTask(task, event);
    this.queue.push(task.id - 1);
  }

  // ---------------------------------------------------------------- table timers

  private tickChecks(): void {
    if (!this.checking.size) return;
    const f = this.cfg.fleet;
    for (const idx of [...this.checking]) {
      const task = this.tasks[idx];
      if (this.t < task.checkUntil) continue;
      this.checking.delete(idx);
      const s = task.submitted ?? { mistake: false, bug: false };
      const lint = f.checks === "lint" && s.mistake;
      const ci = !lint && f.ciTests && ((s.bug && this.rng.chance(0.7)) || (s.mistake && this.rng.chance(0.3)));
      if (lint || ci) {
        task.lintFeedback = lint;
        if (lint) this.stats.rejectedLint++;
        else this.stats.rejectedCi++;
        this.log("warn", lint ? "rejected_lint" : "rejected_ci", { task: task.id }, `task-${task.id}`, `#${task.id}`);
        this.requeue(task, "reject");
        continue;
      }
      task.lintFeedback = false;
      this.setTask(task, "pass");
      this.log("ok", "merged", { task: task.id }, `task-${task.id}`, `#${task.id}`);
      if (s.mistake) this.stats.escapedMistakes++;
      if ((s.mistake && this.rng.chance(0.85)) || (s.bug && this.rng.chance(0.6))) {
        task.revertAt = this.t + this.rng.int(60, 240);
        this.reverts.push(idx);
      }
    }
  }

  private tickLeases(): void {
    if (!this.orphans.size || !this.cfg.fleet.leaseTimeout) return;
    for (const idx of [...this.orphans]) {
      const task = this.tasks[idx];
      if (task.status !== "claimed" || task.live > 0) {
        this.orphans.delete(idx);
        continue;
      }
      if (this.t < task.leaseUntil) continue;
      this.orphans.delete(idx);
      this.stats.leaseExpired++;
      this.log("info", "lease_expired", { task: task.id }, `task-${task.id}`, `#${task.id}`);
      this.requeue(task, "lease_expired");
    }
  }

  private tickReverts(): void {
    for (let i = this.reverts.length - 1; i >= 0; i--) {
      const task = this.tasks[this.reverts[i]];
      if (task.revertAt === null || this.t < task.revertAt) continue;
      this.reverts.splice(i, 1);
      task.revertAt = null;
      this.setTask(task, "revert");
      this.log("error", "reverted", { task: task.id }, `task-${task.id}`, `#${task.id}`);
    }
  }

  private setTask(task: TaskRow, event: TaskEvent): void {
    const to = nextTaskStatus(task.status, event);
    if (!to) throw new Error(`Invalid task transition: ${task.status} --${event}-->`);
    task.history.push({ t: this.t, from: task.status, event, to });
    this.counts[task.status]--;
    this.counts[to]++;
    task.status = to;
  }

  // ---------------------------------------------------------------- LLM dispatcher

  private dispatcherPlan(d: FleetAgent): void {
    // Every report that arrived since the last turn is read into the dispatcher's context.
    d.ctxHistory += this.inbox * REPORT_TOKENS;
    this.stats.inboxTotal += this.inbox;
    this.inbox = 0;
    this.touch(d);
    if (!this.callModel(d, d.pendingOut)) return;
    if (this.dispatcherGuard(d)) return;
    const batch = Math.min(LLM_BATCH, this.freeSlots(), this.queue.length);
    if (batch > 0) {
      d.pendingBatch = batch;
      return this.transition(d, "delegate");
    }
    this.transition(d, "delegate");
  }

  private dispatcherDelegate(d: FleetAgent): void {
    if (d.pendingBatch > 0) {
      if (!this.callModel(d, d.pendingOut)) return;
      this.dispatchFromQueue(d.pendingBatch);
    }
    d.pendingBatch = 0;
    this.transition(d, "spawned");
  }

  private dispatcherWait(d: FleetAgent): void {
    if (this.dispatcherGuard(d)) return;
    const work = this.inbox > 0 || (this.freeSlots() > 0 && this.queue.length > 0);
    if (work) return this.transition(d, "children_done");
    d.busy = 1;
  }

  private dispatcherGuard(d: FleetAgent): boolean {
    const s = this.cfg.settings;
    const fill = this.ctx(d) / d.model.contextWindow;
    const canCompact = nextState(d.state, "threshold") === "compacting";
    if (this.ctx(d) > d.model.contextWindow) {
      if (s.autoCompact && canCompact) {
        this.transition(d, "threshold");
        return true;
      }
      this.fail(d, "overflow", { code: "overflow", params: { tokens: fmtK(this.ctx(d)), window: fmtK(d.model.contextWindow) } });
      this.log("error", "dispatcher_overflow", { tokens: fmtK(this.ctx(d)), window: fmtK(d.model.contextWindow) }, d.id, d.name);
      this.endRun({ code: "overflow", params: { tokens: fmtK(this.ctx(d)), window: fmtK(d.model.contextWindow) } });
      return true;
    }
    if (s.autoCompact && canCompact && fill > s.compactThreshold && d.ctxHistory > 8_000) {
      this.transition(d, "threshold");
      return true;
    }
    return false;
  }

  private compact(a: FleetAgent): void {
    const summary = Math.max(1_500, Math.round(a.ctxHistory * 0.1));
    const before = this.ctx(a);
    if (!this.callModel(a, summary, false)) return;
    a.ctxHistory = summary;
    a.lastCtx = 0;
    a.compactions++;
    this.log("info", "dispatcher_compacted", { from: fmtK(before), to: fmtK(this.ctx(a)) }, a.id, a.name);
    this.transition(a, "compacted");
  }

  // ---------------------------------------------------------------- model calls & rate limit

  private tpmPerSecond(): number {
    return this.cfg.scenario.rateLimitTpm / 60;
  }

  private refillBucket(): void {
    const slot = this.t % BLOCK_WINDOW;
    this.window429 -= this.slots429[slot];
    this.slots429[slot] = 0;
    this.bucket = Math.min(this.tpmPerSecond() * 3, this.bucket + this.tpmPerSecond());
    if (this.t < this.blockedUntil) this.stats.blockedSeconds++;
  }

  /**
   * Bill one model call (the whole context is input). Returns false when the provider
   * answered 429: the agent stays in its state and retries after a delay.
   */
  private callModel(a: FleetAgent, outTokens: number, appendOutput = true): boolean {
    const input = this.ctx(a);
    const cached = this.cfg.settings.promptCaching ? Math.min(a.lastCtx, input) : 0;
    // Cache reads do not count against the input-token rate limit (Anthropic's cache-aware limits).
    const counted = input - cached;
    if (this.t < this.blockedUntil || counted > this.bucket) {
      this.throttle(a);
      return false;
    }
    this.bucket -= counted;
    a.throttled = 0;
    const out = Math.min(outTokens, a.model.maxOutput);
    a.tokensIn += input;
    a.cachedIn += cached;
    a.tokensOut += out;
    const callCost = requestCost(a.model, { cached, fresh: input - cached, out });
    a.cost += callCost;
    this.cost += callCost;
    a.turns++;
    if (appendOutput) a.ctxHistory += out;
    a.lastCtx = this.ctx(a);
    this.touch(a);
    return true;
  }

  private throttle(a: FleetAgent): void {
    this.stats.rateLimited++;
    a.throttled++;
    if (this.cfg.fleet.backoff) {
      const base = Math.min(32, 2 ** Math.min(5, a.throttled - 1));
      a.busy = base + this.rng.int(0, base);
    } else {
      a.busy = 1;
      this.slots429[this.t % BLOCK_WINDOW]++;
      this.window429++;
      if (this.window429 > BLOCK_THRESHOLD && this.t >= this.blockedUntil) {
        this.blockedUntil = this.t + BLOCK_SECONDS;
        this.slots429.fill(0);
        this.window429 = 0;
        this.log("error", "provider_blocked", { s: BLOCK_SECONDS }, "fleet", "provider");
      }
    }
    if (this.t - this.lastRateLog >= 10) {
      this.lastRateLog = this.t;
      this.log("warn", "rate_limited", { n: this.stats.rateLimited }, "fleet", "provider");
    }
  }

  private touch(a: FleetAgent): void {
    a.peakTokens = Math.max(a.peakTokens, this.ctx(a));
  }

  // ---------------------------------------------------------------- run lifecycle

  private checkFinished(): void {
    const c = this.counts;
    if (c.pending > 0 || c.claimed > 0 || c.checking > 0 || this.reverts.length > 0 || this.live.length > 0) {
      const stuck = !this.cfg.fleet.leaseTimeout && this.orphans.size > 0 && this.orphans.size === c.claimed && c.pending === 0 && c.checking === 0 && this.live.length === 0 && this.reverts.length === 0;
      if (stuck) this.endRun({ code: "stuck", params: { n: this.orphans.size } });
      return;
    }
    const tt = this.totals();
    if (tt.delivered >= this.cfg.scenario.challenge.minDelivered) {
      this.status = "success";
      this.log("ok", "fleet_done", { pct: pct(tt.delivered) }, "fleet", "fleet");
    } else this.endRun({ code: "low_delivery", params: { pct: pct(tt.delivered) } });
  }

  private endRun(reason: FailReason): void {
    if (this.status !== "running") return;
    this.status = "failed";
    this.failReason = reason;
    this.log("error", `fail.${reason.code}`, reason.params, "fleet", "fleet");
    for (const a of this.live) {
      if (!TERMINAL.has(a.state)) {
        a.failReason = { code: "parent_stopped", params: {} };
        a.state = "failed";
        a.endT = this.t;
      }
    }
    this.live = [];
  }

  private sample(cost: number): void {
    this.samples.push({ t: this.t, counts: { ...this.counts }, live: this.live.length, cost, rateLimited: this.stats.rateLimited });
    if (this.samples.length > MAX_SAMPLES) {
      const thinned = this.samples.filter((_, i) => i % 2 === 0);
      this.samples.length = 0;
      this.samples.push(...thinned);
    }
  }

  private log(kind: EventKind, code: string, params: Params, agentId: string, agentName: string): void {
    this.events.push({ t: this.t, agentId, agentName, kind, code, params });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }
}

export interface FleetGrade {
  stars: number;
  delivered: number;
  revertRate: number;
  underBudget: boolean;
  inTime: boolean;
  quality: boolean;
}

/** ★ delivered the target share, ★ under the cost goal, ★ revert rate under the goal and in time. */
export function gradeFleet(sim: FleetSimulation): FleetGrade {
  const c = sim.cfg.scenario.challenge;
  const tt = sim.totals();
  const underBudget = tt.cost <= c.maxCost;
  const inTime = sim.t <= c.maxTime;
  const quality = tt.revertRate <= c.maxRevertRate;
  const ok = sim.status === "success";
  return {
    stars: ok ? 1 + (underBudget ? 1 : 0) + (quality && inTime ? 1 : 0) : 0,
    delivered: tt.delivered, revertRate: tt.revertRate, underBudget, inTime, quality,
  };
}
