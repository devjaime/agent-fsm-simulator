import type { IntentStatus } from "./types";

/** Citripio's own state machine. It only moves along the transitions declared here. */
export const CITRIPIO_STATES = [
  "IDLE", "INPUT_RECEIVED", "INTENT_EXTRACTION", "CONTEXT_ANALYSIS", "AMBIGUITY_DETECTION", "CLARIFICATION_REQUIRED",
  "HUMAN_REVIEW", "PROMPT_COMPILATION", "VALIDATION", "SIMULATION", "READY_TO_EXPORT", "EXPORTED", "ERROR", "CANCELLED",
] as const;
export type CitripioState = (typeof CITRIPIO_STATES)[number];

export type CitripioEvent =
  | "submit" | "analyze" | "extracted" | "context_ready" | "questions_found" | "no_questions"
  | "answer" | "skip_questions" | "ask_more" | "edit" | "approve" | "compiled" | "valid" | "blocked"
  | "prompt_edited" | "simulate" | "simulated" | "simulated_draft" | "export" | "export_draft"
  | "review" | "regenerate" | "import" | "fail" | "retry" | "cancel" | "reset";

export interface CitripioTransition {
  from: CitripioState;
  event: CitripioEvent;
  to: CitripioState;
  /** Side exits (cancel, reset, new input…): the diagram draws them only once taken. */
  side?: true;
}

const MAIN: readonly CitripioTransition[] = [
  { from: "IDLE", event: "submit", to: "INPUT_RECEIVED" },
  { from: "INPUT_RECEIVED", event: "analyze", to: "INTENT_EXTRACTION" },
  { from: "INTENT_EXTRACTION", event: "extracted", to: "CONTEXT_ANALYSIS" },
  { from: "CONTEXT_ANALYSIS", event: "context_ready", to: "AMBIGUITY_DETECTION" },
  { from: "AMBIGUITY_DETECTION", event: "questions_found", to: "CLARIFICATION_REQUIRED" },
  { from: "AMBIGUITY_DETECTION", event: "no_questions", to: "HUMAN_REVIEW" },
  { from: "CLARIFICATION_REQUIRED", event: "answer", to: "CONTEXT_ANALYSIS" },
  { from: "CLARIFICATION_REQUIRED", event: "skip_questions", to: "HUMAN_REVIEW" },
  { from: "CLARIFICATION_REQUIRED", event: "edit", to: "CLARIFICATION_REQUIRED" },
  { from: "HUMAN_REVIEW", event: "ask_more", to: "CLARIFICATION_REQUIRED" },
  { from: "HUMAN_REVIEW", event: "edit", to: "HUMAN_REVIEW" },
  { from: "HUMAN_REVIEW", event: "approve", to: "PROMPT_COMPILATION" },
  { from: "PROMPT_COMPILATION", event: "compiled", to: "VALIDATION" },
  { from: "VALIDATION", event: "valid", to: "READY_TO_EXPORT" },
  { from: "VALIDATION", event: "blocked", to: "HUMAN_REVIEW" },
  { from: "READY_TO_EXPORT", event: "simulate", to: "SIMULATION" },
  { from: "SIMULATION", event: "simulated", to: "READY_TO_EXPORT" },
  { from: "READY_TO_EXPORT", event: "export", to: "EXPORTED" },
  { from: "ERROR", event: "retry", to: "INPUT_RECEIVED" },
];

const side = (from: readonly CitripioState[], event: CitripioEvent, to: CitripioState): CitripioTransition[] =>
  from.map((f) => ({ from: f, event, to, side: true }));

/** States in which Citripio is working and the user can only wait or cancel. */
export const WORKING_STATES: readonly CitripioState[] = [
  "INPUT_RECEIVED", "INTENT_EXTRACTION", "CONTEXT_ANALYSIS", "AMBIGUITY_DETECTION", "PROMPT_COMPILATION", "VALIDATION", "SIMULATION",
];
const RESTING: readonly CitripioState[] = CITRIPIO_STATES.filter((s) => !WORKING_STATES.includes(s));

export const CITRIPIO_TRANSITIONS: readonly CitripioTransition[] = [
  ...MAIN,
  ...side(RESTING.filter((s) => s !== "IDLE"), "submit", "INPUT_RECEIVED"),
  ...side(RESTING, "import", "HUMAN_REVIEW"),
  ...side(["READY_TO_EXPORT", "EXPORTED"], "review", "HUMAN_REVIEW"),
  ...side(["HUMAN_REVIEW", "READY_TO_EXPORT", "EXPORTED"], "regenerate", "PROMPT_COMPILATION"),
  ...side(["HUMAN_REVIEW", "READY_TO_EXPORT", "EXPORTED"], "prompt_edited", "VALIDATION"),
  ...side(["HUMAN_REVIEW", "EXPORTED"], "simulate", "SIMULATION"),
  ...side(["SIMULATION"], "simulated_draft", "HUMAN_REVIEW"),
  ...side(["CLARIFICATION_REQUIRED", "HUMAN_REVIEW"], "export_draft", "EXPORTED"),
  ...side(["EXPORTED"], "export", "EXPORTED"),
  ...side(["EXPORTED"], "export_draft", "EXPORTED"),
  ...side(WORKING_STATES, "fail", "ERROR"),
  ...side([...WORKING_STATES, "CLARIFICATION_REQUIRED", "HUMAN_REVIEW", "READY_TO_EXPORT", "ERROR"], "cancel", "CANCELLED"),
  ...side(CITRIPIO_STATES.filter((s) => s !== "IDLE"), "reset", "IDLE"),
];

export function nextCitripioState(from: CitripioState, event: CitripioEvent): CitripioState | null {
  return CITRIPIO_TRANSITIONS.find((t) => t.from === from && t.event === event)?.to ?? null;
}

/** Bounds that keep the clarify, retry and regenerate cycles finite. Counted per input. */
export interface CitripioLimits {
  maxClarifications: number;
  maxRetries: number;
  maxRegenerations: number;
}

export const DEFAULT_LIMITS: CitripioLimits = { maxClarifications: 3, maxRetries: 2, maxRegenerations: 10 };

type Counter = "clarifications" | "retries" | "regenerations";
const COUNTED: Partial<Record<CitripioEvent, { counter: Counter; limit: keyof CitripioLimits }>> = {
  answer: { counter: "clarifications", limit: "maxClarifications" },
  retry: { counter: "retries", limit: "maxRetries" },
  regenerate: { counter: "regenerations", limit: "maxRegenerations" },
};

/** Holds state names only, never the user's text, so the log is safe to show and export. */
export interface CitripioLogEntry {
  seq: number;
  /** Milliseconds since the machine started. */
  at: number;
  from: CitripioState;
  event: CitripioEvent;
  to: CitripioState;
}

export interface CitripioMachine {
  state: CitripioState;
  startedAt: number;
  seq: number;
  log: readonly CitripioLogEntry[];
  counters: Readonly<Record<Counter, number>>;
  limits: CitripioLimits;
}

const MAX_LOG = 500;
const ZERO = { clarifications: 0, retries: 0, regenerations: 0 } as const;

export class InvalidTransitionError extends Error {
  constructor(readonly from: CitripioState, readonly event: CitripioEvent) {
    super(`Invalid transition: ${from} --${event}-->`);
    this.name = "InvalidTransitionError";
  }
}

export class LimitReachedError extends Error {
  constructor(readonly event: CitripioEvent, readonly limit: number) {
    super(`Limit reached: ${event} is allowed ${limit} times per input`);
    this.name = "LimitReachedError";
  }
}

export function createMachine(now = 0, limits: CitripioLimits = DEFAULT_LIMITS): CitripioMachine {
  return { state: "IDLE", startedAt: now, seq: 0, log: [], counters: ZERO, limits };
}

export function withinLimit(m: CitripioMachine, event: CitripioEvent): boolean {
  const c = COUNTED[event];
  return !c || m.counters[c.counter] < m.limits[c.limit];
}

export function can(m: CitripioMachine, event: CitripioEvent): boolean {
  return nextCitripioState(m.state, event) !== null && withinLimit(m, event);
}

/** Pure: returns the next machine, or throws when the transition is undeclared or over its limit. */
export function dispatch(m: CitripioMachine, event: CitripioEvent, now = 0): CitripioMachine {
  const to = nextCitripioState(m.state, event);
  if (!to) throw new InvalidTransitionError(m.state, event);
  const c = COUNTED[event];
  if (c && !withinLimit(m, event)) throw new LimitReachedError(event, m.limits[c.limit]);
  if (event === "reset") return createMachine(now, m.limits);
  const fresh = event === "submit" || event === "import";
  const base = fresh ? ZERO : m.counters;
  const entry = { seq: m.seq + 1, at: Math.max(0, now - m.startedAt), from: m.state, event, to };
  return {
    ...m, state: to, seq: entry.seq,
    log: [...m.log, entry].slice(-MAX_LOG),
    counters: c ? { ...base, [c.counter]: base[c.counter] + 1 } : base,
  };
}

/** Walks a recorded log through the declared transitions and returns every state visited. */
export function replay(log: readonly CitripioLogEntry[]): CitripioState[] {
  if (!log.length) return ["IDLE"];
  const states: CitripioState[] = [log[0].from];
  for (const e of log) {
    const from = states[states.length - 1];
    const to = nextCitripioState(from, e.event);
    if (e.from !== from || to !== e.to) throw new InvalidTransitionError(from, e.event);
    states.push(to);
  }
  return states;
}

/** Transition counts in the shape the state-machine diagram reads. */
export function transitionCounts(log: readonly CitripioLogEntry[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const e of log) {
    const key = `${e.from}|${e.event}|${e.to}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

const STATUS: Record<CitripioState, IntentStatus> = {
  IDLE: "draft", INPUT_RECEIVED: "draft", CANCELLED: "draft",
  INTENT_EXTRACTION: "analyzing", CONTEXT_ANALYSIS: "analyzing", AMBIGUITY_DETECTION: "analyzing",
  CLARIFICATION_REQUIRED: "needs_clarification", HUMAN_REVIEW: "ready",
  PROMPT_COMPILATION: "compiled", VALIDATION: "compiled", SIMULATION: "validated", READY_TO_EXPORT: "validated",
  EXPORTED: "exported", ERROR: "error",
};

export function statusOf(state: CitripioState): IntentStatus {
  return STATUS[state];
}
