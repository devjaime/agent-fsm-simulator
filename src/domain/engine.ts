import { startupTokens, visibleToolCount, TOKENS, type HarnessSettings, type Loadout, type Role } from "./catalog";
import { nextState, transitionKey, TERMINAL, type AgentEvent, type AgentState } from "./fsm";
import { stepOdds, think, type Thinker } from "./loop";
import { requestCost, type ModelProfile } from "./models";
import { createRng, type Rng } from "./rng";
import type { Scenario } from "./scenarios";

export interface SimConfig {
  scenario: Scenario;
  orchestratorModel: ModelProfile;
  subagentModel: ModelProfile;
  loadout: Loadout;
  settings: HarnessSettings;
  seed: number;
}

export interface Agent extends Thinker {
  id: string;
  name: string;
  role: Role;
  parentId: string | null;
  state: AgentState;
  busy: number;
  /** Startup context paid every turn (system prompt, tool schemas, metadata). */
  ctxBase: number;
  /** Conversation history: outputs, tool results, briefs, summaries. */
  ctxHistory: number;
  peakTokens: number;
  peakFill: number;
  workTotal: number;
  workDone: number;
  workAssigned: number;
  turns: number;
  repeatCount: number;
  verifyFails: number;
  loopTurns: number;
  loops: number;
  compactions: number;
  skillsLoaded: number;
  reliabilityMod: number;
  flakeMitigated: boolean;
  specialist: boolean;
  children: string[];
  tokensIn: number;
  tokensOut: number;
  cachedIn: number;
  cost: number;
  lastCtx: number;
  transitions: Record<string, number>;
  lastTransition: { from: AgentState; event: AgentEvent; to: AgentState; t: number } | null;
  failReason: FailReason | null;
  spawnT: number;
  endT: number | null;
  pendingOut: number;
  pendingResult: { ok: boolean; tokens: number; big: boolean } | null;
  pendingChunks: number[];
}

export type EventKind = "info" | "tool" | "ok" | "warn" | "error" | "delegate" | "compact" | "loop";

export type Params = Record<string, string | number>;

export type FailCode = "turn_limit" | "overflow" | "budget" | "unsafe" | "parent_stopped" | "time_limit" | "crashed" | "stuck" | "low_delivery" | "low_found" | "low_landed";

export interface FailReason {
  code: FailCode;
  params: Params;
}

/** Events carry a message code + params so the UI can render them in any language. */
export interface SimEvent {
  t: number;
  agentId: string;
  agentName: string;
  kind: EventKind;
  code: string;
  params: Params;
}

export type Fx =
  | { kind: "packet"; from: string; to: string; color: string; t: number }
  | { kind: "flash"; agentId: string; color: string; t: number };

export type RunStatus = "ready" | "running" | "success" | "failed";

export interface Sample {
  t: number;
  fill: number;
  tokens: number;
}

const MAX_EVENTS = 600;
const MAX_SAMPLES = 2400;

export class Simulation {
  readonly cfg: SimConfig;
  readonly loadout: Loadout;
  readonly agents: Agent[] = [];
  readonly events: SimEvent[] = [];
  readonly fx: Fx[] = [];
  readonly samples = new Map<string, Sample[]>();
  t = 0;
  status: RunStatus = "ready";
  failReason: FailReason | null = null;
  private readonly rng: Rng;
  private readonly byId = new Map<string, Agent>();
  private childSeq = 1;

  constructor(cfg: SimConfig) {
    this.cfg = cfg;
    this.loadout = { ...cfg.loadout, ...cfg.scenario.loadoutOverride, hooks: { ...cfg.loadout.hooks } };
    this.rng = createRng(cfg.seed);
    this.createAgent("orchestrator", cfg.orchestratorModel, null, cfg.scenario.workUnits, "main");
  }

  get root(): Agent {
    return this.agents[0];
  }

  agent(id: string): Agent | undefined {
    return this.byId.get(id);
  }

  ctx(a: Agent): number {
    return a.ctxBase + a.ctxHistory;
  }

  fill(a: Agent): number {
    return this.ctx(a) / a.model.contextWindow;
  }

  /** Quality multiplier: drops once the context passes the model's quality horizon. */
  rotFactor(a: Agent): number {
    const tokens = this.ctx(a);
    const h = a.model.qualityHorizon;
    if (tokens <= h) return 1;
    const span = Math.max(1, a.model.contextWindow - h);
    return 1 - 0.45 * Math.min(1, (tokens - h) / span);
  }

  /** Tool selection degrades when more tool schemas are visible than the model handles well. */
  toolConfusion(a: Agent): number {
    const n = visibleToolCount(this.loadout, this.cfg.settings);
    const cap = a.model.toolCapacity;
    if (n <= cap) return 1;
    return Math.max(0.6, 1 - (0.35 * (n - cap)) / cap);
  }

  successProb(a: Agent): number {
    // Harder tasks hurt weaker models more: reliability^(1 + 6·difficulty). A loop softens it.
    const rel = clamp(a.model.reliability + a.reliabilityMod, 0.05, 0.99);
    const base = stepOdds(a.model, rel, this.cfg.scenario.toolDifficulty, a.deepThink);
    return clamp(base * this.rotFactor(a) * this.toolConfusion(a), 0.05, 0.99);
  }

  totals() {
    let cost = 0, tokensIn = 0, tokensOut = 0, cachedIn = 0, turns = 0, compactions = 0, loops = 0;
    for (const a of this.agents) {
      cost += a.cost; tokensIn += a.tokensIn; tokensOut += a.tokensOut; cachedIn += a.cachedIn;
      turns += a.turns; compactions += a.compactions; loops += a.loops;
    }
    const r = this.root;
    return {
      cost, tokensIn, tokensOut, cachedIn, turns, compactions, loops,
      agents: this.agents.length,
      progress: r.workTotal === 0 ? 1 : r.workDone / r.workTotal,
    };
  }

  isActive(a: Agent): boolean {
    return !TERMINAL.has(a.state) && a.state !== "idle";
  }

  /** Advance the world by one simulated second. */
  step(): void {
    if (this.status === "ready") {
      this.status = "running";
      this.log(this.root, "info", "prompt", { scenario: this.cfg.scenario.id });
      this.transition(this.root, "start");
    }
    if (this.status !== "running") return;
    this.t++;
    for (const a of [...this.agents]) {
      if (!this.isActive(a)) continue;
      a.busy--;
      if (a.busy <= 0) this.complete(a);
      if (this.status !== "running") break;
    }
    if (this.status === "running" && this.totals().cost > this.cfg.settings.budgetUsd) {
      this.fail(this.root, "budget", { code: "budget", params: { usd: this.cfg.settings.budgetUsd } });
    }
    this.sample();
  }

  runToEnd(maxTicks = 80_000): void {
    while ((this.status === "ready" || this.status === "running") && this.t < maxTicks) this.step();
    if (this.status === "running") this.fail(this.root, "turn_limit", { code: "time_limit", params: {} });
  }

  // ---------------------------------------------------------------- internals

  private createAgent(role: Role, model: ModelProfile, parentId: string | null, work: number, name: string): Agent {
    const a: Agent = {
      id: role === "orchestrator" ? "main" : `sub-${this.childSeq}`,
      name, role, parentId, model, state: "idle", busy: 0,
      ctxBase: startupTokens(this.loadout, this.cfg.settings, role).total,
      ctxHistory: role === "orchestrator" ? this.cfg.scenario.promptTokens ?? 0 : 0, peakTokens: 0, peakFill: 0,
      workTotal: work, workDone: 0, workAssigned: 0,
      turns: 0, repeatCount: 0, verifyFails: 0, loopTurns: 0, loops: 0, compactions: 0, skillsLoaded: 0,
      reliabilityMod: 0, flakeMitigated: false, specialist: false, children: [],
      tokensIn: 0, tokensOut: 0, cachedIn: 0, cost: 0, lastCtx: 0,
      transitions: {}, lastTransition: null, failReason: null, spawnT: this.t, endT: null,
      deepThink: false, marathons: 0, pendingOut: 0, pendingResult: null, pendingChunks: [],
    };
    if (role === "subagent") this.childSeq++;
    this.agents.push(a);
    this.byId.set(a.id, a);
    this.samples.set(a.id, []);
    this.touch(a);
    return a;
  }

  private transition(a: Agent, event: AgentEvent): void {
    const to = nextState(a.state, event);
    if (!to) throw new Error(`Invalid transition: ${a.state} --${event}-->`);
    const key = transitionKey(a.state, event, to);
    a.transitions[key] = (a.transitions[key] ?? 0) + 1;
    a.lastTransition = { from: a.state, event, to, t: this.t };
    a.state = to;
    this.enter(a);
  }

  private fail(a: Agent, event: AgentEvent, reason: FailReason): void {
    if (TERMINAL.has(a.state)) return;
    a.failReason = reason;
    this.log(a, "error", `fail.${reason.code}`, reason.params);
    this.fx.push({ kind: "flash", agentId: a.id, color: "#ff4d6d", t: this.t });
    this.transition(a, event);
  }

  private duration(a: Agent, outTokens: number): number {
    return Math.max(1, Math.ceil(a.model.latency + outTokens / a.model.speed));
  }

  private enter(a: Agent): void {
    const r = this.rng;
    switch (a.state) {
      case "planning":
        a.pendingOut = think(a, r.int(300, 1200) + (a.role === "orchestrator" ? 200 : 0), r);
        if (a.deepThink) this.log(a, "loop", "marathon", { tokens: fmtK(a.pendingOut) });
        a.busy = this.duration(a, a.pendingOut);
        break;
      case "tool_call": {
        const sc = this.cfg.scenario;
        const big = sc.big.chance > 0 && r.chance(sc.big.chance);
        const tokens = big ? r.int(sc.big.min, sc.big.max) : r.int(sc.result.min, sc.result.max);
        a.pendingResult = { ok: r.chance(this.successProb(a)), tokens, big };
        a.busy = r.int(2, 6) + (this.loadout.hooks.safetyGuard ? 1 : 0);
        break;
      }
      case "observing":
        a.busy = 1;
        break;
      case "delegating": {
        const remaining = a.workTotal - a.workDone - a.workAssigned;
        const s = this.cfg.settings;
        const k = Math.max(1, s.delegation === "always"
          ? Math.min(s.maxParallel, remaining)
          : Math.min(s.maxParallel, Math.max(2, this.cfg.scenario.parallel), remaining));
        const baseChunk = Math.floor(remaining / k);
        const extra = remaining % k;
        a.pendingChunks = Array.from({ length: k }, (_, i) => baseChunk + (i < extra ? 1 : 0));
        a.pendingOut = TOKENS.brief * k;
        // Briefs go out as parallel Task calls: billed in full, timed like one brief plus overhead.
        a.busy = this.duration(a, TOKENS.brief) + k;
        break;
      }
      case "waiting":
        a.busy = 1;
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
        this.onTerminal(a);
        break;
      case "idle":
        break;
    }
  }

  private complete(a: Agent): void {
    switch (a.state) {
      case "planning": return this.completePlanning(a);
      case "tool_call": return this.completeToolCall(a);
      case "observing": return this.completeObserving(a);
      case "delegating": return this.completeDelegating(a);
      case "waiting": return this.completeWaiting(a);
      case "compacting": return this.completeCompacting(a);
      case "verifying": return this.completeVerifying(a);
      case "looping": return this.completeLooping(a);
      default: return;
    }
  }

  private completePlanning(a: Agent): void {
    const maxSkills = Math.min(this.loadout.skills, 4);
    if (a.skillsLoaded < maxSkills && this.rng.chance(0.12)) {
      a.skillsLoaded++;
      a.ctxHistory += TOKENS.skillBody;
      a.reliabilityMod += 0.02;
      this.log(a, "info", "skill_loaded", { tokens: fmtK(TOKENS.skillBody) });
    }
    this.callModel(a, a.pendingOut);
    if (this.guard(a)) return;
    const remaining = a.workTotal - a.workDone - a.workAssigned;
    if (remaining <= 0) return this.transition(a, "verify");
    if (this.shouldDelegate(a, remaining)) return this.transition(a, "delegate");
    this.transition(a, "act");
  }

  private completeToolCall(a: Agent): void {
    if (!this.loadout.hooks.safetyGuard && this.rng.chance(0.004)) {
      return this.fail(a, "unsafe", { code: "unsafe", params: {} });
    }
    this.transition(a, "result");
  }

  private completeObserving(a: Agent): void {
    const res = a.pendingResult ?? { ok: false, tokens: 0, big: false };
    a.pendingResult = null;
    a.ctxHistory += res.tokens;
    if (res.big) this.log(a, "warn", "huge_result", { tokens: fmtK(res.tokens) });
    if (res.ok) {
      a.workDone++;
      a.repeatCount = 0;
      this.log(a, "tool", "tool_ok", { tokens: fmtK(res.tokens), done: a.workDone, total: a.workTotal });
    } else {
      a.repeatCount++;
      this.log(a, "warn", "tool_fail", { n: a.repeatCount });
    }
    this.touch(a);
    if (this.guard(a)) return;
    const loopy = a.repeatCount >= 3 || (a.repeatCount >= 2 && this.rng.chance(a.model.loopTendency * 2));
    if (loopy) {
      a.loops++;
      this.log(a, "loop", "loop_repeat");
      return this.transition(a, "repeat_detected");
    }
    this.transition(a, "continue");
  }

  private completeDelegating(a: Agent): void {
    this.callModel(a, a.pendingOut);
    if (this.guard(a)) return;
    for (const chunk of a.pendingChunks) {
      const child = this.createAgent("subagent", this.cfg.subagentModel, a.id, chunk, `sub-${this.childSeq}`);
      child.ctxHistory = TOKENS.brief;
      if (!this.rng.chance(a.model.delegationSkill)) {
        child.reliabilityMod -= 0.12;
        this.log(child, "warn", "vague_brief");
      }
      if (this.loadout.agents > 0 && this.rng.chance(Math.min(0.9, 0.3 + this.loadout.agents * 0.08))) {
        child.specialist = true;
        child.reliabilityMod += 0.04;
      }
      a.workAssigned += chunk;
      a.children.push(child.id);
      this.touch(child);
      this.fx.push({ kind: "packet", from: a.id, to: child.id, color: "#4dabf7", t: this.t });
      this.log(a, "delegate", "spawned", { name: child.name, specialist: child.specialist ? 1 : 0, chunk, model: child.model.short });
      this.transition(child, "start");
    }
    a.pendingChunks = [];
    this.transition(a, "spawned");
  }

  private completeWaiting(a: Agent): void {
    const running = a.children.some((id) => {
      const c = this.byId.get(id);
      return c !== undefined && !TERMINAL.has(c.state);
    });
    if (running) {
      a.busy = 2;
      return;
    }
    if (this.guard(a)) return;
    this.transition(a, "children_done");
  }

  private completeCompacting(a: Agent): void {
    const summary = Math.max(1_500, Math.round(a.ctxHistory * 0.1));
    const before = this.ctx(a);
    this.bill(a, summary);
    a.ctxHistory = summary;
    a.lastCtx = 0; // the cached prefix is gone
    a.compactions++;
    this.log(a, "compact", "compacted", { from: fmtK(before), to: fmtK(this.ctx(a)) });
    this.fx.push({ kind: "flash", agentId: a.id, color: "#b197fc", t: this.t });
    if (a.workDone > 0 && this.rng.chance(0.15)) {
      a.workDone--;
      this.log(a, "warn", "lost_detail");
    }
    if (a.turns >= this.maxTurns()) return this.fail(a, "turn_limit", { code: "turn_limit", params: { n: this.maxTurns() } });
    this.transition(a, "compacted");
  }

  private completeVerifying(a: Agent): void {
    const sc = this.cfg.scenario;
    const isRoot = a.role === "orchestrator";
    const flake = isRoot ? sc.flakiness * (a.flakeMitigated ? 0.15 : 1) : 0;
    const weakness = 1 + Math.max(0, 0.95 - (a.model.reliability + a.reliabilityMod)) * 4;
    const bugP = Math.min(0.95, sc.verifyDifficulty * (isRoot ? 1 : 0.5) * weakness * (2 - this.rotFactor(a)));
    const flaky = this.rng.chance(flake);
    const bug = !flaky && this.rng.chance(bugP);
    if (!flaky && !bug) {
      a.ctxHistory += 600;
      a.verifyFails = 0;
      this.log(a, "ok", "checks_green");
      return this.transition(a, "pass");
    }
    a.ctxHistory += this.rng.int(1_500, 5_000);
    a.verifyFails++;
    a.workDone = Math.max(0, a.workDone - 1);
    this.log(a, "warn", flaky ? "test_flaky" : "bug_found", { n: a.verifyFails });
    this.touch(a);
    if (this.guard(a)) return;
    if (a.verifyFails >= 3) {
      a.loops++;
      this.log(a, "loop", "loop_verify");
      return this.transition(a, "repeat_detected");
    }
    this.transition(a, "fail");
  }

  private completeLooping(a: Agent): void {
    this.callModel(a, this.rng.int(200, 600));
    a.ctxHistory += this.rng.int(1_500, 4_000);
    a.loopTurns++;
    this.touch(a);
    if (this.guard(a)) return;
    if (this.loadout.hooks.loopGuard && a.loopTurns >= 2) {
      a.ctxHistory += TOKENS.hookInjection;
      this.resetLoop(a);
      a.flakeMitigated = true;
      this.log(a, "ok", "guard_break");
      return this.transition(a, "guard_break");
    }
    const escape = (this.cfg.settings.autoRetryLoop ? 0.05 : 0.1) * Math.max(0.05, 1 - 3.5 * a.model.loopTendency);
    if (this.rng.chance(escape)) {
      this.resetLoop(a);
      a.flakeMitigated = this.rng.chance(0.35);
      this.log(a, "ok", "self_escape", { loops: a.loops });
      return this.transition(a, "self_escape");
    }
    this.transition(a, "spin");
  }

  private resetLoop(a: Agent): void {
    a.loopTurns = 0;
    a.repeatCount = 0;
    a.verifyFails = 0;
  }

  private shouldDelegate(a: Agent, remaining: number): boolean {
    const s = this.cfg.settings;
    if (a.role !== "orchestrator" || s.delegation === "never" || s.maxParallel < 1) return false;
    if (s.delegation === "always") return remaining >= 2;
    const sc = this.cfg.scenario;
    return (sc.parallel > 1 && remaining >= 4)
      || (this.fill(a) > 0.45 && remaining >= 2)
      || (sc.big.chance >= 0.3 && sc.parallel > 1 && remaining >= 2);
  }

  private maxTurns(): number {
    const s = this.cfg.settings;
    return Math.round(s.maxTurns * (s.autoRetryLoop ? 1.5 : 1));
  }

  /**
   * Hard checks after context grows: turn limit, overflow (with emergency compaction),
   * auto-compaction threshold and the context-monitor hook. Returns true if it moved the agent.
   */
  private guard(a: Agent): boolean {
    const s = this.cfg.settings;
    if (a.turns >= this.maxTurns()) {
      this.fail(a, "turn_limit", { code: "turn_limit", params: { n: this.maxTurns() } });
      return true;
    }
    const canCompact = nextState(a.state, "threshold") === "compacting";
    const tokens = this.ctx(a);
    if (tokens > a.model.contextWindow) {
      const fits = a.ctxBase + Math.max(1_500, a.ctxHistory * 0.1) < a.model.contextWindow;
      if (s.autoCompact && canCompact && fits) {
        this.log(a, "compact", "emergency_compact", { tokens: fmtK(tokens), window: fmtK(a.model.contextWindow) });
        this.transition(a, "threshold");
        return true;
      }
      this.fail(a, "overflow", { code: "overflow", params: { tokens: fmtK(tokens), window: fmtK(a.model.contextWindow) } });
      return true;
    }
    if (!canCompact || a.ctxHistory < 8_000) return false;
    if (s.autoCompact && this.fill(a) > s.compactThreshold) {
      this.log(a, "compact", "auto_compact", { pct: pct(this.fill(a)) });
      this.transition(a, "threshold");
      return true;
    }
    if (this.loadout.hooks.contextMonitor && this.fill(a) > 0.6 && a.ctxHistory > 20_000) {
      this.log(a, "compact", "monitor_compact", { pct: pct(this.fill(a)) });
      this.transition(a, "threshold");
      return true;
    }
    return false;
  }

  /** Bill one model call: the whole context is input, every turn. */
  private bill(a: Agent, outTokens: number): void {
    const input = this.ctx(a);
    const out = Math.min(outTokens, a.model.maxOutput);
    const cached = this.cfg.settings.promptCaching ? Math.min(a.lastCtx, input) : 0;
    const fresh = input - cached;
    a.tokensIn += input;
    a.cachedIn += cached;
    a.tokensOut += out;
    a.cost += requestCost(a.model, { cached, fresh, out });
    a.turns++;
  }

  private callModel(a: Agent, outTokens: number): void {
    this.bill(a, outTokens);
    a.ctxHistory += Math.min(outTokens, a.model.maxOutput);
    if (this.loadout.hooks.contextMonitor && this.fill(a) > 0.6) a.ctxHistory += TOKENS.hookInjection;
    a.lastCtx = this.ctx(a);
    this.touch(a);
  }

  private touch(a: Agent): void {
    const tokens = this.ctx(a);
    a.peakTokens = Math.max(a.peakTokens, tokens);
    a.peakFill = Math.max(a.peakFill, tokens / a.model.contextWindow);
  }

  private onTerminal(a: Agent): void {
    if (a.role === "subagent") {
      const p = a.parentId ? this.byId.get(a.parentId) : undefined;
      if (!p || TERMINAL.has(p.state)) return;
      p.workAssigned -= a.workTotal;
      if (a.state === "done") {
        const summary = this.rng.int(1_200, 2_500);
        p.ctxHistory += summary;
        p.workDone += a.workTotal;
        this.fx.push({ kind: "packet", from: a.id, to: p.id, color: "#51cf66", t: this.t });
        this.log(p, "ok", "summary_returned", { name: a.name, tokens: fmtK(summary), peak: fmtK(a.peakTokens) });
      } else {
        p.ctxHistory += 400;
        this.fx.push({ kind: "packet", from: a.id, to: p.id, color: "#ff6b6b", t: this.t });
        this.log(p, "warn", "child_failed", { name: a.name, reason: a.failReason?.code ?? "parent_stopped", units: a.workTotal });
      }
      this.touch(p);
      return;
    }
    // Orchestrator finished: the run ends.
    this.status = a.state === "done" ? "success" : "failed";
    this.failReason = a.failReason;
    for (const id of a.children) {
      const c = this.byId.get(id);
      if (c && !TERMINAL.has(c.state)) {
        c.failReason = { code: "parent_stopped", params: {} };
        this.transition(c, "abort");
      }
    }
    if (a.state === "done") this.log(a, "ok", "task_complete");
    else this.log(a, "error", "run_failed", { reason: a.failReason?.code ?? "parent_stopped" });
  }

  private sample(): void {
    for (const a of this.agents) {
      if (!this.isActive(a) && a.endT !== null && a.endT < this.t - 1) continue;
      const arr = this.samples.get(a.id)!;
      arr.push({ t: this.t, fill: this.fill(a), tokens: this.ctx(a) });
      if (arr.length > MAX_SAMPLES) {
        const thinned = arr.filter((_, i) => i % 2 === 0);
        arr.length = 0;
        arr.push(...thinned);
      }
    }
  }

  private log(a: Agent, kind: EventKind, code: string, params: Params = {}): void {
    this.events.push({ t: this.t, agentId: a.id, agentName: a.name, kind, code, params });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }
}

export interface Grade {
  stars: number;
  underBudget: boolean;
  inTime: boolean;
}

export function grade(sim: Simulation): Grade {
  const c = sim.cfg.scenario.challenge;
  const underBudget = sim.totals().cost <= c.maxCost;
  const inTime = sim.t <= c.maxTime;
  if (sim.status !== "success") return { stars: 0, underBudget, inTime };
  return { stars: 1 + (underBudget ? 1 : 0) + (inTime ? 1 : 0), underBudget, inTime };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function fmtK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}k`;
  return `${Math.round(n)}`;
}

export function pct(f: number): string {
  return `${Math.round(f * 100)}%`;
}
