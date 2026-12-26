import type { FailReason } from "./engine";
import { nextState, TERMINAL, transitionKey, type AgentEvent, type AgentState } from "./fsm";
import { stepOdds, type Thinker } from "./loop";
import { requestCost, type ModelProfile } from "./models";

/**
 * The bookkeeping every agent shares, whatever mode it runs in: its place in the shared
 * agent FSM, its context and what it has been billed. Swarm and Orca agents extend this.
 */
export interface CoreAgent extends Thinker {
  id: string;
  name: string;
  state: AgentState;
  /** Seconds left in the current state. */
  busy: number;
  ctxBase: number;
  ctxHistory: number;
  lastCtx: number;
  peakTokens: number;
  turns: number;
  tokensIn: number;
  tokensOut: number;
  cachedIn: number;
  cost: number;
  compactions: number;
  loops: number;
  transitions: Record<string, number>;
  lastTransition: { from: AgentState; event: AgentEvent; to: AgentState; t: number } | null;
  failReason: FailReason | null;
  spawnT: number;
  endT: number | null;
}

export function coreAgent(id: string, name: string, model: ModelProfile, ctxBase: number, t: number): CoreAgent {
  return {
    id, name, model, state: "idle", busy: 0, ctxBase, ctxHistory: 0, lastCtx: 0, peakTokens: ctxBase,
    turns: 0, tokensIn: 0, tokensOut: 0, cachedIn: 0, cost: 0, compactions: 0, loops: 0, deepThink: false, marathons: 0,
    transitions: {}, lastTransition: null, failReason: null, spawnT: t, endT: null,
  };
}

export const ctxOf = (a: CoreAgent) => a.ctxBase + a.ctxHistory;

/** Move an agent along a declared FSM transition; anything else is a bug in the engine. */
export function moveAgent(a: CoreAgent, event: AgentEvent, t: number): void {
  const to = nextState(a.state, event);
  if (!to) throw new Error(`Invalid transition: ${a.state} --${event}-->`);
  const key = transitionKey(a.state, event, to);
  a.transitions[key] = (a.transitions[key] ?? 0) + 1;
  a.lastTransition = { from: a.state, event, to, t };
  a.state = to;
  if (TERMINAL.has(to)) a.endT = t;
}

/** Seconds a model call takes: latency plus output at the model's speed. */
export function callSeconds(a: CoreAgent, outTokens: number): number {
  return Math.max(1, Math.ceil(a.model.latency + outTokens / a.model.speed));
}

/**
 * Bill one model call: the whole context is input (cache reads at the model's cache rate), output is appended
 * to the history. Returns the call's cost in USD.
 */
export function billCall(a: CoreAgent, outTokens: number, promptCaching: boolean, appendOutput = true): number {
  const input = ctxOf(a);
  const cached = promptCaching ? Math.min(a.lastCtx, input) : 0;
  const out = Math.min(outTokens, a.model.maxOutput);
  const cost = requestCost(a.model, { cached, fresh: input - cached, out });
  a.tokensIn += input;
  a.cachedIn += cached;
  a.tokensOut += out;
  a.cost += cost;
  a.turns++;
  if (appendOutput) a.ctxHistory += out;
  a.lastCtx = ctxOf(a);
  a.peakTokens = Math.max(a.peakTokens, a.lastCtx);
  return cost;
}

/** Summarize history to ~10% (at least 1.5k tokens). Returns the call's cost. */
export function compactAgent(a: CoreAgent, promptCaching: boolean): number {
  const summary = Math.max(1_500, Math.round(a.ctxHistory * 0.1));
  const cost = billCall(a, summary, promptCaching, false);
  a.ctxHistory = summary;
  a.lastCtx = 0;
  a.compactions++;
  return cost;
}

/** Tool success odds for a model on a task of the given difficulty (0..1). */
export function toolSuccess(model: ModelProfile, difficulty: number, deepThink = false): number {
  const base = stepOdds(model, Math.min(0.99, model.reliability), difficulty, deepThink);
  return Math.min(0.99, Math.max(0.05, base));
}
