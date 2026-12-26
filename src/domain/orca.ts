import { billCall, callSeconds, compactAgent, coreAgent, ctxOf, moveAgent, toolSuccess, type CoreAgent } from "./agentcore";
import { startupTokens, TOKENS, type HarnessSettings, type Hooks, type Loadout } from "./catalog";
import { fmtK, pct, type EventKind, type FailReason, type Params, type RunStatus, type SimEvent } from "./engine";
import { TERMINAL, type AgentEvent } from "./fsm";
import { think } from "./loop";
import type { ModelProfile } from "./models";
import { createRng, type Rng } from "./rng";

/**
 * Orca mode: parallel coding agents, each in its own git worktree (one `.git`, one branch
 * and one folder per task), after Orca's model: Create → Setup → Work → Review → CI → Merge
 * → Archive. One human reviews diffs and approves risky commands; an optional coordinator
 * splits a run into workers and is woken when they report.
 */

// ------------------------------------------------------------------ worktree lifecycle

export type LaneStatus =
  | "queued" | "creating" | "setup" | "working" | "review" | "ci" | "merging" | "conflict"
  | "merged" | "reported" | "archived" | "failed";
export type LaneEvent =
  | "create" | "created" | "setup_done" | "submit" | "report" | "give_up" | "annotate" | "approve"
  | "discard" | "ci_fail" | "ci_pass" | "conflict" | "resolved" | "merge" | "archive";

export const LANE_STATUSES: readonly LaneStatus[] = [
  "queued", "creating", "setup", "working", "review", "ci", "merging", "conflict", "merged", "reported", "archived", "failed",
];

export const LANE_TRANSITIONS: readonly { from: LaneStatus; event: LaneEvent; to: LaneStatus }[] = [
  { from: "queued", event: "create", to: "creating" },
  { from: "creating", event: "created", to: "setup" },
  { from: "setup", event: "setup_done", to: "working" },
  { from: "working", event: "submit", to: "review" },
  { from: "working", event: "report", to: "reported" },
  { from: "working", event: "give_up", to: "failed" },
  { from: "review", event: "annotate", to: "working" },
  { from: "review", event: "approve", to: "ci" },
  { from: "review", event: "discard", to: "archived" },
  { from: "ci", event: "ci_fail", to: "working" },
  { from: "ci", event: "ci_pass", to: "merging" },
  { from: "merging", event: "conflict", to: "conflict" },
  { from: "conflict", event: "resolved", to: "ci" },
  { from: "merging", event: "merge", to: "merged" },
  { from: "merged", event: "archive", to: "archived" },
  { from: "reported", event: "archive", to: "archived" },
];

export function nextLaneStatus(from: LaneStatus, event: LaneEvent): LaneStatus | null {
  return LANE_TRANSITIONS.find((t) => t.from === from && t.event === event)?.to ?? null;
}

export const FINAL_LANE: ReadonlySet<LaneStatus> = new Set(["archived", "failed"]);

// ------------------------------------------------------------------ scenarios & settings

export type Isolation = "worktrees" | "shared";
export type StartupPolicy = "start-immediately" | "wait-for-setup";
export type CoordinatorMode = "event" | "polling";
export type ReviewMode = "careful" | "rubber-stamp";
export type PermissionMode = "manual" | "yolo";

export interface OrcaSettings {
  /** One git worktree per task, or every agent in the same folder. */
  isolation: Isolation;
  /** orca.yaml setupAgentStartupPolicy. */
  startup: StartupPolicy;
  /** orca.yaml worktree.sharedDirectories: node_modules is linked, not installed per worktree. */
  sharedDirectories: boolean;
  /** Tasks split along real code boundaries (false: they touch the same shared files). */
  splitByBoundaries: boolean;
  /** Best-of-N scenarios: how many worktrees attempt the same fix. */
  bestOfN: number;
  coordinator: CoordinatorMode;
  review: ReviewMode;
  permissions: PermissionMode;
  agentMaxTurns: number;
  budgetUsd: number;
}

export interface LaneSpec {
  name: string;
  work: { min: number; max: number };
  kind: "code" | "report";
  files: string[];
  /** Files it also touches when the work is not split along code boundaries. */
  sharedFiles: string[];
  /** Branches that must be on main before this one's CI can pass. */
  after: string[];
  /** Best of N: chance one attempt really fixes the bug. */
  solve: number;
}

export interface OrcaScenario {
  kind: "orca";
  id: string;
  title: string;
  prompt: string;
  lesson: string;
  lanes: LaneSpec[];
  /** Every worktree attempts the same task; one diff is kept. */
  bestOf: boolean;
  /** A coordinator agent creates the workers and consolidates their reports. */
  coordinated: boolean;
  setupSeconds: number;
  nodeModulesMb: number;
  bugRate: number;
  /** Chance CI catches a bad diff (a repro test makes it high). */
  ciCatch: number;
  toolDifficulty: number;
  /** Chance an agent run reaches for a risky command (force push, prod migration, rm -rf). */
  riskyRate: number;
  result: { min: number; max: number };
  setup: { orca?: Partial<OrcaSettings>; settings?: Partial<HarnessSettings>; hooks?: Partial<Hooks> };
  challenge: { maxCost: number; maxTime: number; minLanded: number };
}

export function defaultOrcaSettings(): OrcaSettings {
  return {
    isolation: "worktrees", startup: "wait-for-setup", sharedDirectories: true, splitByBoundaries: true, bestOfN: 2,
    coordinator: "event", review: "careful", permissions: "manual", agentMaxTurns: 40, budgetUsd: 25,
  };
}

const lane = (name: string, kind: LaneSpec["kind"], work: [number, number], files: string[] = [], sharedFiles: string[] = [], after: string[] = [], solve = 1): LaneSpec => ({
  name, kind, work: { min: work[0], max: work[1] }, files, sharedFiles, after, solve,
});

export const ORCA_SCENARIOS: readonly OrcaScenario[] = [
  {
    kind: "orca",
    id: "orca-feature-split",
    title: "Feature split three ways",
    prompt: "One feature, three worktrees: api-endpoint, ui-form and e2e-tests, each with its own agent",
    lesson: "Two agents in one folder overwrite each other's half-finished edits: a worktree per task fixes that. But worktrees isolate the work, not the integration: split along real code boundaries or the merges conflict. Wait for setup before the agent starts, and keep Manual approvals: Orca's permissive default lets an agent run a risky command nobody saw. (From the Orca post on jaimehernandez.dev.)",
    lanes: [
      lane("api-endpoint", "code", [4, 6], ["api/routes.ts", "api/schema.ts"], ["types.ts", "package.json"]),
      lane("ui-form", "code", [4, 6], ["ui/Form.tsx", "ui/form.css"], ["types.ts", "i18n.json"]),
      lane("e2e-tests", "code", [3, 5], ["e2e/checkout.spec.ts"], ["package.json", "i18n.json"], ["api-endpoint", "ui-form"]),
    ],
    bestOf: false, coordinated: false, setupSeconds: 45, nodeModulesMb: 450, bugRate: 0.3, ciCatch: 0.5, toolDifficulty: 0.1, riskyRate: 0.35,
    result: { min: 1_500, max: 5_000 },
    setup: { orca: { isolation: "shared", startup: "start-immediately", splitByBoundaries: false, permissions: "yolo" } },
    challenge: { maxCost: 2, maxTime: 600, minLanded: 1 },
  },
  {
    kind: "orca",
    id: "orca-best-of-n",
    title: "Best of N",
    prompt: "A hard login bug: same prompt in parallel worktrees (orchestrator model vs subagent model), keep the better diff",
    lesson: "A hard bug fixed by one agent is a sequence of tries; N worktrees make it N tries at once, and you keep the diff that really fixes it. It costs N× the quota, not N× the wait. The gain only shows if someone compares the diffs carefully: a rubber stamp keeps whichever arrived first.",
    lanes: [lane("fix-login", "code", [3, 5], ["auth/session.ts"], [], [], 0.28)],
    bestOf: true, coordinated: false, setupSeconds: 40, nodeModulesMb: 450, bugRate: 0.1, ciCatch: 0.35, toolDifficulty: 0.15, riskyRate: 0.15,
    result: { min: 2_000, max: 6_000 },
    setup: { orca: { bestOfN: 1, review: "rubber-stamp" } },
    challenge: { maxCost: 2, maxTime: 330, minLanded: 1 },
  },
  {
    kind: "orca",
    id: "orca-checkout-qa",
    title: "Checkout QA with a coordinator",
    prompt: "Audit the checkout and summarize blockers: pricing, coupons, payments and emails, one worker per area",
    lesson: "The coordinator should end its turn and be woken by worker_done: a coordinator that polls the workers' terminals reads their whole output every few seconds and burns tokens while nothing happens. And four dev servers in one folder fight over the same port: each worker needs its own worktree to test the real flow.",
    lanes: [
      lane("pricing", "report", [3, 5]),
      lane("coupons", "report", [3, 5]),
      lane("payments", "report", [3, 5]),
      lane("emails", "report", [3, 5]),
    ],
    bestOf: false, coordinated: true, setupSeconds: 40, nodeModulesMb: 450, bugRate: 0, ciCatch: 0.5, toolDifficulty: 0.12, riskyRate: 0.1,
    result: { min: 2_000, max: 6_000 },
    setup: { orca: { coordinator: "polling", isolation: "shared" } },
    challenge: { maxCost: 1.4, maxTime: 400, minLanded: 1 },
  },
];

export function findOrcaScenario(id: string): OrcaScenario {
  const s = ORCA_SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown Orca scenario: ${id}`);
  return s;
}

export function isOrcaScenario(id: string): boolean {
  return ORCA_SCENARIOS.some((x) => x.id === id);
}

export function applyOrcaSetup(sc: OrcaScenario, loadout: Loadout, settings: HarnessSettings, orca: OrcaSettings) {
  return {
    loadout: { ...loadout, hooks: { ...loadout.hooks, ...sc.setup.hooks } },
    settings: { ...settings, ...sc.setup.settings },
    orca: { ...orca, ...sc.setup.orca },
  };
}

// ------------------------------------------------------------------ runtime types

export type LaneOutcome = "merged" | "reported" | "discarded" | "failed" | null;

export interface Lane {
  id: number;
  name: string;
  spec: LaneSpec;
  status: LaneStatus;
  outcome: LaneOutcome;
  model: ModelProfile;
  files: string[];
  agentIds: string[];
  /** The diff on the branch has a bug (or, best of N, does not really fix it). */
  bug: boolean;
  attempts: number;
  rounds: number;
  /** When the branch was cut from main: later merges touching its files conflict. */
  baseT: number;
  until: number;
  setupUntil: number;
  /** Environment hits while working (clobbered edits, port clashes). */
  envHits: number;
  incident: boolean;
  goodReport: boolean;
  diskMb: number;
  waitingDeps: boolean;
  history: { t: number; from: LaneStatus; event: LaneEvent; to: LaneStatus }[];
}

export interface OrcaAgent extends CoreAgent {
  role: "coordinator" | "worker";
  laneId: number;
  workTotal: number;
  workDone: number;
  toolCalls: number;
  repeatCount: number;
  verifyFails: number;
  loopTurns: number;
  pendingOut: number;
  pendingResult: { ok: boolean; tokens: number } | null;
  /** Tool call index at which it reaches for a risky command, if it does. */
  riskyAt: number | null;
  waitingApproval: boolean;
  /** Someone else's half-edit is in its folder: the next local test run is red. */
  dirty: boolean;
}

type ReviewItem =
  | { kind: "approval"; agentId: string; cmd: string }
  | { kind: "review"; laneId: number }
  | { kind: "compare"; laneIds: number[] }
  | { kind: "resolve"; laneId: number };

export interface Reviewer {
  current: ReviewItem | null;
  until: number;
  queue: ReviewItem[];
  busySeconds: number;
}

export interface OrcaConfig {
  scenario: OrcaScenario;
  coordinatorModel: ModelProfile;
  agentModel: ModelProfile;
  loadout: Loadout;
  settings: HarnessSettings;
  orca: OrcaSettings;
  seed: number;
}

export interface OrcaSample {
  t: number;
  counts: Record<LaneStatus, number>;
  cost: number;
  queue: number;
}

export interface OrcaTotals {
  cost: number;
  tokensIn: number;
  cachedIn: number;
  tokensOut: number;
  runs: number;
  lanes: number;
  landed: number;
  required: number;
  landedShare: number;
  merged: number;
  reported: number;
  discarded: number;
  failed: number;
  conflicts: number;
  clobbers: number;
  envFailures: number;
  incidents: number;
  approvals: number;
  annotations: number;
  ciFails: number;
  escaped: number;
  badReports: number;
  setupSeconds: number;
  diskMb: number;
  diskPeakMb: number;
  humanBusy: number;
  humanQueue: number;
  coordinatorTokens: number;
  progress: number;
}

const MAX_EVENTS = 600;
const SAMPLE_EVERY = 2;
const TIME_CAP_FACTOR = 4;
const CHECKOUT_MB = 60;
const SHARED_SETUP_SECONDS = 5;
const CI_SECONDS = 40;
const ARCHIVE_SECONDS = 3;
const MAX_ATTEMPTS = 3;
const REPORT_TOKENS = 1_500;
const TERMINAL_TOKENS = 4_000;
const POLL_SECONDS = 10;
const CLOBBER_P = 0.012;
const PORT_PENALTY = 0.5;
const RISKY = ["git push --force", "pnpm db:migrate --env=prod", "rm -rf ../shared", "curl … | sh"];

// ------------------------------------------------------------------ simulation

export class OrcaSimulation {
  readonly kind = "orca" as const;
  readonly cfg: OrcaConfig;
  readonly lanes: Lane[] = [];
  readonly agents: OrcaAgent[] = [];
  readonly coordinator: OrcaAgent | null = null;
  readonly reviewer: Reviewer = { current: null, until: 0, queue: [], busySeconds: 0 };
  /** Files merged into main and when. */
  readonly main = new Map<string, number>();
  readonly events: SimEvent[] = [];
  readonly samples: OrcaSample[] = [];
  t = 0;
  status: RunStatus = "ready";
  failReason: FailReason | null = null;

  private readonly rng: Rng;
  private readonly byId = new Map<string, OrcaAgent>();
  private readonly base: number;
  private sharedSetupUntil: number | null = null;
  private inbox = 0;
  private nextPoll = 0;
  private cost = 0;
  private diskMb = 0;
  private stats = {
    conflicts: 0, clobbers: 0, envFailures: 0, incidents: 0, approvals: 0, annotations: 0, ciFails: 0,
    escaped: 0, setupSeconds: 0, diskPeakMb: 0, humanPeak: 0,
  };

  constructor(cfg: OrcaConfig) {
    this.cfg = cfg;
    // Spread consecutive seeds apart: small seeds give mulberry32 correlated early draws.
    this.rng = createRng(Math.imul(cfg.seed, 0x9e3779b1) ^ 0x5bd1e995);
    this.base = startupTokens(cfg.loadout, cfg.settings, "subagent").total;
    const sc = cfg.scenario;
    const specs = sc.bestOf
      ? Array.from({ length: Math.max(1, cfg.orca.bestOfN) }, (_, i) => ({ ...sc.lanes[0], name: `${sc.lanes[0].name}-${i + 1}` }))
      : sc.lanes;
    specs.forEach((spec, i) => {
      // Best of N pits the two chosen models against each other, alternating.
      const model = sc.bestOf && i % 2 === 0 ? cfg.coordinatorModel : cfg.agentModel;
      this.lanes.push({
        id: i, name: spec.name, spec, status: "queued", outcome: null, model,
        files: [...spec.files, ...(cfg.orca.splitByBoundaries ? [] : spec.sharedFiles)],
        agentIds: [], bug: false, attempts: 0, rounds: 0, baseT: 0, until: 0, setupUntil: 0, envHits: 0,
        incident: false, goodReport: false, diskMb: 0, waitingDeps: false, history: [],
      });
    });
    if (sc.coordinated) {
      const c = this.makeAgent("coordinator", "coordinator", "coordinator", cfg.coordinatorModel, -1,
        startupTokens(cfg.loadout, cfg.settings, "orchestrator").total);
      (this as { coordinator: OrcaAgent | null }).coordinator = c;
    }
  }

  agent(id: string): OrcaAgent | undefined {
    return this.byId.get(id);
  }

  lane(id: number): Lane | undefined {
    return this.lanes[id];
  }

  /** The live agent working in a worktree, if any. */
  laneAgent(l: Lane): OrcaAgent | null {
    const id = l.agentIds[l.agentIds.length - 1];
    const a = id ? this.byId.get(id) : undefined;
    return a && !TERMINAL.has(a.state) ? a : null;
  }

  totals(): OrcaTotals {
    let cost = 0, tokensIn = 0, cachedIn = 0, tokensOut = 0;
    for (const a of this.agents) {
      cost += a.cost; tokensIn += a.tokensIn; cachedIn += a.cachedIn; tokensOut += a.tokensOut;
    }
    const by = (o: LaneOutcome) => this.lanes.filter((l) => l.outcome === o).length;
    const reported = this.lanes.filter((l) => l.outcome === "reported" && l.goodReport).length;
    const merged = by("merged");
    const required = this.cfg.scenario.bestOf ? 1 : this.lanes.length;
    const landed = merged + reported;
    return {
      cost, tokensIn, cachedIn, tokensOut,
      runs: this.agents.filter((a) => a.role === "worker").length,
      lanes: this.lanes.length, landed, required, landedShare: Math.min(1, landed / required),
      merged, reported, discarded: by("discarded"), failed: by("failed"),
      conflicts: this.stats.conflicts, clobbers: this.stats.clobbers, envFailures: this.stats.envFailures,
      incidents: this.stats.incidents, approvals: this.stats.approvals, annotations: this.stats.annotations,
      ciFails: this.stats.ciFails, escaped: this.stats.escaped,
      badReports: this.lanes.filter((l) => l.outcome === "reported" && !l.goodReport).length,
      setupSeconds: this.stats.setupSeconds, diskMb: this.diskMb, diskPeakMb: this.stats.diskPeakMb,
      humanBusy: this.reviewer.busySeconds, humanQueue: this.reviewer.queue.length + (this.reviewer.current ? 1 : 0),
      coordinatorTokens: this.coordinator?.tokensIn ?? 0,
      progress: this.lanes.length ? this.lanes.filter((l) => FINAL_LANE.has(l.status)).length / this.lanes.length : 1,
    };
  }

  timeCap(): number {
    return this.cfg.scenario.challenge.maxTime * TIME_CAP_FACTOR;
  }

  runToEnd(): void {
    while (this.status === "ready" || this.status === "running") this.step();
  }

  /** Advance the world by one simulated second. */
  step(): void {
    if (this.status === "ready") {
      this.status = "running";
      this.log("info", "or_start", { n: this.lanes.length, isolation: this.cfg.orca.isolation }, "orca", "orca");
      if (this.coordinator) this.go(this.coordinator, "start");
      else for (const l of this.lanes) this.createLane(l);
    }
    if (this.status !== "running") return;
    this.t++;
    for (const l of this.lanes) this.tickLane(l);
    for (const a of this.agents) {
      if (this.status !== "running") break;
      this.tickAgent(a);
    }
    this.tickClobbers();
    this.tickReviewer();
    if (this.status === "running" && this.cost > this.cfg.orca.budgetUsd) this.endRun({ code: "budget", params: { usd: this.cfg.orca.budgetUsd } });
    if (this.status === "running" && this.t >= this.timeCap()) this.endRun({ code: "time_limit", params: {} });
    if (this.status === "running") this.checkFinished();
    if (this.t % SAMPLE_EVERY === 0 || this.status !== "running") this.sample();
  }

  // ---------------------------------------------------------------- lanes

  private setLane(l: Lane, event: LaneEvent): void {
    const to = nextLaneStatus(l.status, event);
    if (!to) throw new Error(`Invalid worktree transition: ${l.status} --${event}-->`);
    l.history.push({ t: this.t, from: l.status, event, to });
    l.status = to;
  }

  private createLane(l: Lane): void {
    this.setLane(l, "create");
    l.baseT = this.t;
    l.until = this.t + 2;
    this.log("info", "or_create", { lane: l.name, isolation: this.cfg.orca.isolation }, `lane-${l.id}`, l.name);
  }

  private addDisk(l: Lane, mb: number): void {
    l.diskMb += mb;
    this.diskMb += mb;
    this.stats.diskPeakMb = Math.max(this.stats.diskPeakMb, this.diskMb);
  }

  private tickLane(l: Lane): void {
    const o = this.cfg.orca;
    switch (l.status) {
      case "creating": {
        if (this.t < l.until) return;
        this.setLane(l, "created");
        let seconds: number;
        if (o.isolation === "shared") {
          // One folder: the first agent installs dependencies once, the rest share them.
          if (this.sharedSetupUntil === null) {
            this.sharedSetupUntil = this.t + this.cfg.scenario.setupSeconds;
            this.stats.setupSeconds += this.cfg.scenario.setupSeconds;
            this.addDisk(l, CHECKOUT_MB + this.cfg.scenario.nodeModulesMb);
          }
          l.setupUntil = this.sharedSetupUntil;
          seconds = Math.max(0, l.setupUntil - this.t);
        } else {
          seconds = o.sharedDirectories ? SHARED_SETUP_SECONDS : this.cfg.scenario.setupSeconds;
          l.setupUntil = this.t + seconds;
          this.stats.setupSeconds += seconds;
          this.addDisk(l, CHECKOUT_MB + (o.sharedDirectories ? 0 : this.cfg.scenario.nodeModulesMb));
        }
        this.log("info", "or_setup", { lane: l.name, s: seconds }, `lane-${l.id}`, l.name);
        if (o.startup === "start-immediately") this.startRun(l, false);
        return;
      }
      case "setup":
        if (this.t < l.setupUntil) return;
        this.setLane(l, "setup_done");
        if (!this.laneAgent(l)) this.startRun(l, false);
        return;
      case "ci":
        if (this.t < l.until) return;
        if (l.spec.after.some((dep) => this.lanes.find((x) => x.spec.name === dep)?.outcome !== "merged")) {
          if (!l.waitingDeps) this.log("info", "or_ci_wait", { lane: l.name, deps: l.spec.after.join(", ") }, `lane-${l.id}`, l.name);
          l.waitingDeps = true;
          l.until = this.t + 5;
          return;
        }
        if (l.waitingDeps) {
          // Rebased on the new main: CI runs again.
          l.waitingDeps = false;
          l.until = this.t + CI_SECONDS;
          return;
        }
        if (l.bug && this.rng.chance(this.cfg.scenario.ciCatch)) {
          this.stats.ciFails++;
          this.log("warn", "or_ci_fail", { lane: l.name }, `lane-${l.id}`, l.name);
          this.setLane(l, "ci_fail");
          return this.startRun(l, true);
        }
        this.setLane(l, "ci_pass");
        return this.tryMerge(l);
      case "merged":
      case "reported":
        if (this.t < l.until) return;
        this.archive(l);
        return;
      default:
        return;
    }
  }

  private tryMerge(l: Lane): void {
    if (this.cfg.orca.isolation === "worktrees") {
      const clash = l.files.filter((f) => (this.main.get(f) ?? -1) > l.baseT);
      if (clash.length) {
        this.stats.conflicts++;
        this.setLane(l, "conflict");
        this.log("error", "or_conflict", { lane: l.name, files: clash.join(", ") }, `lane-${l.id}`, l.name);
        this.reviewer.queue.push({ kind: "resolve", laneId: l.id });
        return;
      }
    }
    for (const f of l.files) this.main.set(f, this.t);
    this.setLane(l, "merge");
    l.outcome = "merged";
    l.until = this.t + ARCHIVE_SECONDS;
    if (l.bug) {
      this.stats.escaped++;
      this.log("error", "or_escaped", { lane: l.name }, `lane-${l.id}`, l.name);
    } else this.log("ok", "or_merged", { lane: l.name }, `lane-${l.id}`, l.name);
  }

  private archive(l: Lane): void {
    this.setLane(l, "archive");
    this.diskMb -= l.diskMb;
    l.diskMb = 0;
    this.log("info", "or_archived", { lane: l.name }, `lane-${l.id}`, l.name);
  }

  // ---------------------------------------------------------------- agent runs

  private makeAgent(id: string, name: string, role: OrcaAgent["role"], model: ModelProfile, laneId: number, ctxBase: number): OrcaAgent {
    const a: OrcaAgent = {
      ...coreAgent(id, name, model, ctxBase, this.t),
      role, laneId, workTotal: 0, workDone: 0, toolCalls: 0, repeatCount: 0, verifyFails: 0, loopTurns: 0,
      pendingOut: 0, pendingResult: null, riskyAt: null, waitingApproval: false, dirty: false,
    };
    this.agents.push(a);
    this.byId.set(a.id, a);
    return a;
  }

  /** Start an agent run in a worktree: the first one, or a rework run after notes or a red CI. */
  private startRun(l: Lane, rework: boolean): void {
    const sc = this.cfg.scenario;
    const r = this.rng;
    l.attempts++;
    if (rework) l.rounds++;
    const a = this.makeAgent(`${l.name}·${l.agentIds.length + 1}`, l.name, "worker", l.model, l.id, this.base);
    a.workTotal = rework ? r.int(1, 2) : r.int(l.spec.work.min, l.spec.work.max);
    a.ctxHistory = TOKENS.brief + (rework ? 1_500 : 0);
    a.riskyAt = r.chance(sc.riskyRate) ? r.int(1, Math.max(1, a.workTotal)) : null;
    const weakness = 1 + Math.max(0, 0.95 - l.model.reliability) * 4;
    if (sc.bestOf) {
      const odds = Math.min(0.95, l.spec.solve * (l.model.reliability / 0.9) ** 2 + (rework ? 0.1 : 0));
      l.bug = !r.chance(odds);
    } else l.bug = r.chance(Math.min(0.9, sc.bugRate * weakness * (rework ? 0.4 : 1)));
    l.agentIds.push(a.id);
    this.go(a, "start");
  }

  private go(a: OrcaAgent, event: AgentEvent): void {
    moveAgent(a, event, this.t);
    this.enter(a);
  }

  private fail(a: OrcaAgent, event: AgentEvent, reason: FailReason): void {
    if (TERMINAL.has(a.state)) return;
    a.failReason = reason;
    this.go(a, event);
  }

  private enter(a: OrcaAgent): void {
    const r = this.rng;
    switch (a.state) {
      case "planning":
        a.pendingOut = think(a, a.role === "coordinator" ? 500 : r.int(300, 900), r);
        if (a.deepThink) this.log("loop", "marathon", { tokens: fmtK(a.pendingOut) }, a.id, a.name);
        a.busy = callSeconds(a, a.pendingOut);
        break;
      case "tool_call":
        this.toolCall(a);
        break;
      case "observing":
      case "waiting":
        a.busy = 1;
        break;
      case "delegating":
        a.busy = callSeconds(a, a.pendingOut);
        break;
      case "compacting":
        a.busy = 2 + callSeconds(a, 2_500);
        break;
      case "verifying":
        a.busy = r.int(4, 9);
        break;
      case "looping":
        a.busy = r.int(3, 7);
        break;
      case "done":
      case "failed":
        a.busy = 0;
        if (a.role === "worker") this.onRunEnd(a);
        break;
      case "idle":
        break;
    }
  }

  private toolCall(a: OrcaAgent): void {
    const r = this.rng;
    const l = this.lanes[a.laneId];
    const o = this.cfg.orca;
    a.toolCalls++;
    a.busy = r.int(3, 7);
    const tokens = r.int(this.cfg.scenario.result.min, this.cfg.scenario.result.max);
    if (this.t < l.setupUntil) {
      // start-immediately: the agent runs commands before pnpm install has finished.
      this.stats.envFailures++;
      this.log("warn", "or_env_fail", { lane: l.name }, a.id, a.name);
      a.pendingResult = { ok: false, tokens: 600 };
      return;
    }
    if (a.riskyAt !== null && a.toolCalls >= a.riskyAt) {
      const cmd = RISKY[r.int(0, RISKY.length - 1)];
      a.riskyAt = null;
      if (o.permissions === "yolo") {
        this.stats.incidents++;
        l.incident = true;
        this.log("error", "or_yolo", { lane: l.name, cmd }, a.id, a.name);
      } else {
        this.stats.approvals++;
        a.waitingApproval = true;
        this.reviewer.queue.unshift({ kind: "approval", agentId: a.id, cmd });
        this.log("warn", "or_approval", { lane: l.name, cmd }, a.id, a.name);
        a.pendingResult = { ok: false, tokens: 400 };
        return;
      }
    }
    let odds = toolSuccess(a.model, this.cfg.scenario.toolDifficulty, a.deepThink);
    const servers = this.lanes.filter((x) => x.status === "working" && x.spec.kind === "report").length;
    if (o.isolation === "shared" && l.spec.kind === "report" && servers > 1) {
      // Four dev servers in one folder: port 3000 is already in use.
      odds *= PORT_PENALTY;
      if (this.rng.chance(0.4)) {
        l.envHits++;
        this.log("warn", "or_port", { lane: l.name }, a.id, a.name);
      }
    }
    a.pendingResult = { ok: r.chance(odds), tokens };
  }

  private tickAgent(a: OrcaAgent): void {
    if (TERMINAL.has(a.state) || a.state === "idle" || a.waitingApproval) return;
    a.busy--;
    if (a.busy > 0) return;
    switch (a.state) {
      case "planning":
        return a.role === "coordinator" ? this.coordinatorPlan(a) : this.workerPlan(a);
      case "tool_call":
        return this.go(a, "result");
      case "observing":
        return this.workerObserve(a);
      case "verifying":
        return this.workerVerify(a);
      case "looping":
        return this.workerLoop(a);
      case "delegating":
        return this.coordinatorDelegate(a);
      case "waiting":
        return this.coordinatorWait(a);
      case "compacting": {
        this.cost += compactAgent(a, this.cfg.settings.promptCaching);
        return this.go(a, "compacted");
      }
      default:
        return;
    }
  }

  private call(a: OrcaAgent, out: number): boolean {
    this.cost += billCall(a, out, this.cfg.settings.promptCaching);
    return this.status === "running";
  }

  private guard(a: OrcaAgent): boolean {
    const s = this.cfg.settings;
    if (a.role === "worker" && a.turns >= this.cfg.orca.agentMaxTurns) {
      this.fail(a, "turn_limit", { code: "turn_limit", params: { n: this.cfg.orca.agentMaxTurns } });
      return true;
    }
    const ctx = ctxOf(a);
    const canCompact = a.state === "planning" || a.state === "observing" || a.state === "waiting" || a.state === "looping";
    if (ctx > a.model.contextWindow) {
      if (s.autoCompact && canCompact) {
        this.go(a, "threshold");
        return true;
      }
      const params = { tokens: fmtK(ctx), window: fmtK(a.model.contextWindow) };
      this.fail(a, "overflow", { code: "overflow", params });
      if (a.role === "coordinator") this.endRun({ code: "overflow", params });
      return true;
    }
    if (s.autoCompact && canCompact && ctx > s.compactThreshold * a.model.contextWindow && a.ctxHistory > 8_000) {
      this.go(a, "threshold");
      return true;
    }
    return false;
  }

  private workerPlan(a: OrcaAgent): void {
    if (!this.call(a, a.pendingOut)) return;
    if (this.guard(a)) return;
    if (a.workDone >= a.workTotal) return this.go(a, "verify");
    this.go(a, "act");
  }

  private workerObserve(a: OrcaAgent): void {
    const res = a.pendingResult ?? { ok: false, tokens: 0 };
    a.pendingResult = null;
    a.ctxHistory += res.tokens;
    a.peakTokens = Math.max(a.peakTokens, ctxOf(a));
    if (res.ok) {
      a.workDone++;
      a.repeatCount = 0;
    } else a.repeatCount++;
    if (this.guard(a)) return;
    if (a.repeatCount >= 3 || (a.repeatCount >= 2 && this.rng.chance(a.model.loopTendency * 2))) {
      a.loops++;
      return this.go(a, "repeat_detected");
    }
    this.go(a, "continue");
  }

  private workerVerify(a: OrcaAgent): void {
    const red = a.dirty || this.rng.chance(0.1);
    a.dirty = false;
    if (!red) {
      a.ctxHistory += 400;
      return this.go(a, "pass");
    }
    a.ctxHistory += this.rng.int(1_000, 3_000);
    a.verifyFails++;
    a.workDone = Math.max(0, a.workDone - 1);
    if (this.guard(a)) return;
    if (a.verifyFails >= 3) {
      a.loops++;
      return this.go(a, "repeat_detected");
    }
    this.go(a, "fail");
  }

  private workerLoop(a: OrcaAgent): void {
    if (!this.call(a, this.rng.int(200, 600))) return;
    a.ctxHistory += this.rng.int(1_000, 3_000);
    a.loopTurns++;
    if (this.guard(a)) return;
    const escape = () => {
      a.loopTurns = 0;
      a.repeatCount = 0;
      a.verifyFails = 0;
    };
    if (this.cfg.loadout.hooks.loopGuard && a.loopTurns >= 2) {
      escape();
      return this.go(a, "guard_break");
    }
    if (this.rng.chance(0.12 * Math.max(0.05, 1 - 3.5 * a.model.loopTendency))) {
      escape();
      return this.go(a, "self_escape");
    }
    this.go(a, "spin");
  }

  private onRunEnd(a: OrcaAgent): void {
    const l = this.lanes[a.laneId];
    if (this.status !== "running" || l.status !== "working") return;
    if (a.state === "done") {
      if (l.spec.kind === "report") {
        l.goodReport = l.envHits <= 2;
        this.setLane(l, "report");
        l.outcome = "reported";
        l.until = this.t + ARCHIVE_SECONDS;
        this.inbox++;
        this.log(l.goodReport ? "ok" : "warn", l.goodReport ? "or_report" : "or_bad_report", { lane: l.name }, a.id, a.name);
        return;
      }
      this.setLane(l, "submit");
      this.log("info", "or_submit", { lane: l.name }, a.id, a.name);
      if (this.cfg.scenario.bestOf) this.queueCompare();
      else this.reviewer.queue.push({ kind: "review", laneId: l.id });
      return;
    }
    if (l.attempts < MAX_ATTEMPTS) return this.startRun(l, false);
    this.setLane(l, "give_up");
    l.outcome = "failed";
    this.inbox++;
    this.log("error", "or_give_up", { lane: l.name, n: l.attempts }, a.id, a.name);
    if (this.cfg.scenario.bestOf) this.queueCompare();
  }

  // ---------------------------------------------------------------- shared folder

  private tickClobbers(): void {
    if (this.cfg.orca.isolation !== "shared") return;
    const working = this.lanes.filter((l) => l.status === "working" && l.spec.kind === "code" && this.laneAgent(l));
    if (working.length < 2) return;
    for (const l of working) {
      if (!this.rng.chance(CLOBBER_P * (working.length - 1))) continue;
      const victim = this.laneAgent(l)!;
      const others = working.filter((x) => x !== l);
      const by = others[this.rng.int(0, others.length - 1)];
      victim.workDone = Math.max(0, victim.workDone - 1);
      victim.dirty = true;
      l.envHits++;
      this.stats.clobbers++;
      this.log("warn", "or_clobber", { lane: l.name, by: by.name }, victim.id, victim.name);
    }
  }

  // ---------------------------------------------------------------- the human

  private queueCompare(): void {
    const live = this.lanes.filter((l) => !FINAL_LANE.has(l.status));
    if (live.some((l) => l.status !== "review") || this.reviewer.queue.some((i) => i.kind === "compare") || this.reviewer.current?.kind === "compare") return;
    if (!live.length) return;
    this.reviewer.queue.push({ kind: "compare", laneIds: live.map((l) => l.id) });
  }

  private tickReviewer(): void {
    const rv = this.reviewer;
    if (rv.current) {
      rv.busySeconds++;
      if (this.t < rv.until) return;
      const item = rv.current;
      rv.current = null;
      this.finishReview(item);
    }
    if (!rv.queue.length) return;
    const item = rv.queue.shift()!;
    rv.current = item;
    const careful = this.cfg.orca.review === "careful";
    const r = this.rng;
    const seconds =
      item.kind === "approval" ? r.int(8, 15)
      : item.kind === "resolve" ? r.int(25, 40)
      : item.kind === "compare" ? (careful ? 20 + 10 * item.laneIds.length : 8)
      : careful ? r.int(45, 75) : r.int(6, 10);
    rv.until = this.t + seconds;
  }

  private finishReview(item: ReviewItem): void {
    const careful = this.cfg.orca.review === "careful";
    const r = this.rng;
    switch (item.kind) {
      case "approval": {
        const a = this.byId.get(item.agentId);
        if (!a) return;
        a.waitingApproval = false;
        this.log("ok", "or_denied", { lane: this.lanes[a.laneId].name, cmd: item.cmd }, a.id, a.name);
        return;
      }
      case "review": {
        const l = this.lanes[item.laneId];
        if (l.status !== "review") return;
        if (l.bug && r.chance(careful ? 0.85 : 0.1)) return this.annotate(l);
        this.approve(l);
        return;
      }
      case "compare": {
        const cands = item.laneIds.map((id) => this.lanes[id]).filter((l) => l.status === "review");
        if (!cands.length) return;
        const good = cands.filter((l) => !l.bug);
        let winner: Lane;
        if (careful) {
          // None really fixes it: every attempt gets notes and tries again, still in parallel.
          if (!good.length) return cands.forEach((l) => this.annotate(l));
          winner = good[0];
        } else {
          // A rubber stamp keeps whichever diff arrived first.
          const submitted = (l: Lane) => {
            for (let i = l.history.length - 1; i >= 0; i--) if (l.history[i].event === "submit") return l.history[i].t;
            return 0;
          };
          winner = cands.reduce((a, b) => (submitted(b) < submitted(a) ? b : a));
        }
        for (const l of cands) {
          if (l === winner) continue;
          this.setLane(l, "discard");
          l.outcome = "discarded";
          this.diskMb -= l.diskMb;
          l.diskMb = 0;
          this.log("info", "or_discard", { lane: l.name }, `lane-${l.id}`, l.name);
        }
        this.approve(winner);
        return;
      }
      case "resolve": {
        const l = this.lanes[item.laneId];
        if (l.status !== "conflict") return;
        if (r.chance(0.15)) l.bug = true;
        l.baseT = this.t;
        this.setLane(l, "resolved");
        l.until = this.t + CI_SECONDS;
        this.log("info", "or_resolved", { lane: l.name }, `lane-${l.id}`, l.name);
        return;
      }
    }
  }

  private annotate(l: Lane): void {
    this.stats.annotations++;
    this.setLane(l, "annotate");
    this.log("warn", "or_annotate", { lane: l.name }, `lane-${l.id}`, l.name);
    this.startRun(l, true);
  }

  private approve(l: Lane): void {
    this.setLane(l, "approve");
    l.until = this.t + CI_SECONDS;
    this.log("ok", "or_approve", { lane: l.name }, `lane-${l.id}`, l.name);
  }

  // ---------------------------------------------------------------- coordinator

  private coordinatorPlan(c: OrcaAgent): void {
    if (this.guard(c)) return;
    // Event mode reads the reports that woke it; polling also reads every live terminal.
    const live = this.lanes.filter((l) => this.laneAgent(l)).length;
    c.ctxHistory += this.inbox * REPORT_TOKENS + (this.cfg.orca.coordinator === "polling" ? live * TERMINAL_TOKENS : 0);
    this.inbox = 0;
    if (!this.call(c, c.pendingOut)) return;
    if (this.guard(c)) return;
    if (this.lanes.every((l) => l.status !== "queued") && this.lanes.every((l) => FINAL_LANE.has(l.status) || l.status === "reported")) {
      this.log("ok", "or_coord_done", { n: this.lanes.filter((l) => l.goodReport).length }, c.id, c.name);
      return this.go(c, "verify");
    }
    c.pendingOut = 250 * Math.max(1, this.lanes.filter((l) => l.status === "queued").length);
    this.go(c, "delegate");
  }

  private coordinatorDelegate(c: OrcaAgent): void {
    const queued = this.lanes.filter((l) => l.status === "queued");
    if (queued.length) {
      if (!this.call(c, c.pendingOut)) return;
      for (const l of queued) this.createLane(l);
      this.log("delegate", "or_workers", { n: queued.length }, c.id, c.name);
    }
    this.nextPoll = this.t + POLL_SECONDS;
    this.go(c, "spawned");
  }

  private coordinatorWait(c: OrcaAgent): void {
    const allDone = this.lanes.every((l) => FINAL_LANE.has(l.status) || l.status === "reported");
    if (this.inbox > 0 || allDone) return this.go(c, "children_done");
    if (this.cfg.orca.coordinator === "polling" && this.t >= this.nextPoll) {
      this.log("info", "or_poll", { n: this.lanes.filter((l) => this.laneAgent(l)).length }, c.id, c.name);
      return this.go(c, "children_done");
    }
    c.busy = 1;
  }

  // ---------------------------------------------------------------- run lifecycle

  private checkFinished(): void {
    if (!this.lanes.every((l) => FINAL_LANE.has(l.status))) return;
    if (this.coordinator && !TERMINAL.has(this.coordinator.state)) return;
    const tt = this.totals();
    if (tt.landedShare >= this.cfg.scenario.challenge.minLanded) {
      this.status = "success";
      this.log("ok", "or_done", { n: tt.landed }, "orca", "orca");
    } else this.endRun({ code: "low_landed", params: { pct: pct(tt.landedShare) } });
  }

  private endRun(reason: FailReason): void {
    if (this.status !== "running") return;
    this.status = "failed";
    this.failReason = reason;
    this.log("error", `fail.${reason.code}`, reason.params, "orca", "orca");
    for (const a of this.agents) {
      if (!TERMINAL.has(a.state)) {
        a.failReason = { code: "parent_stopped", params: {} };
        a.state = "failed";
        a.endT = this.t;
      }
    }
  }

  private sample(): void {
    const counts = Object.fromEntries(LANE_STATUSES.map((s) => [s, 0])) as Record<LaneStatus, number>;
    for (const l of this.lanes) counts[l.status]++;
    this.samples.push({ t: this.t, counts, cost: this.cost, queue: this.totals().humanQueue });
  }

  private log(kind: EventKind, code: string, params: Params, agentId: string, agentName: string): void {
    this.events.push({ t: this.t, agentId, agentName, kind, code, params });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }
}

export interface OrcaGrade {
  stars: number;
  landedShare: number;
  underBudget: boolean;
  inTime: boolean;
  clean: boolean;
}

/** ★ landed every required worktree, ★ under the cost goal, ★ in time with no shipped bug and no incident. */
export function gradeOrca(sim: OrcaSimulation): OrcaGrade {
  const c = sim.cfg.scenario.challenge;
  const tt = sim.totals();
  const underBudget = tt.cost <= c.maxCost;
  const inTime = sim.t <= c.maxTime;
  const clean = tt.escaped === 0 && tt.incidents === 0;
  const ok = sim.status === "success";
  return {
    stars: ok ? 1 + (underBudget ? 1 : 0) + (inTime && clean ? 1 : 0) : 0,
    landedShare: tt.landedShare, underBudget, inTime, clean,
  };
}
