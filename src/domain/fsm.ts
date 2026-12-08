/**
 * The agent state machine. Every agent (orchestrator or subagent) runs this same FSM;
 * the engine can only move an agent along the transitions declared here.
 */
export type AgentState =
  | "idle"
  | "planning"
  | "tool_call"
  | "observing"
  | "delegating"
  | "waiting"
  | "compacting"
  | "verifying"
  | "looping"
  | "done"
  | "failed";

export type AgentEvent =
  | "start"
  | "act"
  | "delegate"
  | "verify"
  | "result"
  | "continue"
  | "threshold"
  | "repeat_detected"
  | "compacted"
  | "spawned"
  | "children_done"
  | "pass"
  | "fail"
  | "guard_break"
  | "self_escape"
  | "spin"
  | "overflow"
  | "turn_limit"
  | "budget"
  | "unsafe"
  | "abort";

export interface Transition {
  from: AgentState | "*";
  event: AgentEvent;
  to: AgentState;
  description: string;
}

export const TERMINAL: ReadonlySet<AgentState> = new Set(["done", "failed"]);

export const STATES: readonly { id: AgentState; label: string; description: string }[] = [
  { id: "idle", label: "Idle", description: "Waiting for a prompt." },
  { id: "planning", label: "Planning", description: "Model call: reads the whole context, thinks, decides the next move." },
  { id: "tool_call", label: "Tool call", description: "Executing a tool (Read, Edit, Bash, MCP...)." },
  { id: "observing", label: "Observing", description: "Tool result is appended to the context." },
  { id: "delegating", label: "Delegating", description: "Writing briefs and spawning subagents with fresh contexts." },
  { id: "waiting", label: "Waiting", description: "Blocked until subagents return their summaries." },
  { id: "compacting", label: "Compacting", description: "Summarizing history to free context (some detail is lost)." },
  { id: "verifying", label: "Verifying", description: "Running tests / checks on the result." },
  { id: "looping", label: "Looping", description: "Repeating the same failing action without progress." },
  { id: "done", label: "Done", description: "Task finished and verified." },
  { id: "failed", label: "Failed", description: "Overflow, turn limit, budget, unsafe action or abort." },
];

export const TRANSITIONS: readonly Transition[] = [
  { from: "idle", event: "start", to: "planning", description: "Prompt received" },
  { from: "planning", event: "act", to: "tool_call", description: "Chooses a tool" },
  { from: "planning", event: "delegate", to: "delegating", description: "Splits work into subagents" },
  { from: "planning", event: "verify", to: "verifying", description: "All work done, check it" },
  { from: "planning", event: "threshold", to: "compacting", description: "Context over threshold" },
  { from: "tool_call", event: "result", to: "observing", description: "Tool returns output" },
  { from: "observing", event: "continue", to: "planning", description: "Next turn" },
  { from: "observing", event: "threshold", to: "compacting", description: "Context over threshold" },
  { from: "observing", event: "repeat_detected", to: "looping", description: "Same failure 3×" },
  { from: "compacting", event: "compacted", to: "planning", description: "History summarized" },
  { from: "delegating", event: "spawned", to: "waiting", description: "Subagents running" },
  { from: "waiting", event: "children_done", to: "planning", description: "Summaries received" },
  { from: "waiting", event: "threshold", to: "compacting", description: "Summaries filled context" },
  { from: "verifying", event: "pass", to: "done", description: "Checks green" },
  { from: "verifying", event: "fail", to: "planning", description: "Checks red, fix it" },
  { from: "verifying", event: "repeat_detected", to: "looping", description: "Red 3× in a row" },
  { from: "looping", event: "guard_break", to: "planning", description: "Loop-guard hook forces new strategy" },
  { from: "looping", event: "self_escape", to: "planning", description: "Model notices the loop itself" },
  { from: "looping", event: "spin", to: "looping", description: "Tries the same thing again" },
  { from: "looping", event: "threshold", to: "compacting", description: "Loop filled the context" },
  { from: "*", event: "overflow", to: "failed", description: "Context window exceeded" },
  { from: "*", event: "turn_limit", to: "failed", description: "Max turns reached" },
  { from: "*", event: "budget", to: "failed", description: "Budget exhausted" },
  { from: "*", event: "unsafe", to: "failed", description: "Destructive action without guard" },
  { from: "*", event: "abort", to: "failed", description: "Parent stopped" },
];

export function nextState(from: AgentState, event: AgentEvent): AgentState | null {
  const exact = TRANSITIONS.find((t) => t.from === from && t.event === event);
  if (exact) return exact.to;
  if (TERMINAL.has(from)) return null;
  const wildcard = TRANSITIONS.find((t) => t.from === "*" && t.event === event);
  return wildcard ? wildcard.to : null;
}

export function transitionKey(from: AgentState, event: AgentEvent, to: AgentState): string {
  return `${from}|${event}|${to}`;
}
