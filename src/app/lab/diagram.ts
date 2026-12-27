import { CITRIPIO_STATES, CITRIPIO_TRANSITIONS, transitionCounts, type CitripioLogEntry, type CitripioState } from "../../domain/citripio/fsm";
import type { FsmDiagram, FsmSubject } from "../../ui/fsmView";

export const CITRIPIO_DIAGRAM: FsmDiagram<CitripioState> = {
  states: CITRIPIO_STATES,
  transitions: CITRIPIO_TRANSITIONS,
  labels: "lab.state",
  pos: {
    IDLE: [0.02, 0.05], INPUT_RECEIVED: [0.34, 0.05], INTENT_EXTRACTION: [0.66, 0.05], CONTEXT_ANALYSIS: [0.98, 0.18],
    AMBIGUITY_DETECTION: [0.74, 0.36], CLARIFICATION_REQUIRED: [0.98, 0.54], HUMAN_REVIEW: [0.4, 0.46],
    PROMPT_COMPILATION: [0.12, 0.62], VALIDATION: [0.3, 0.8], READY_TO_EXPORT: [0.62, 0.74], SIMULATION: [0.8, 0.93],
    EXPORTED: [0.98, 0.78], ERROR: [0.02, 0.32], CANCELLED: [0.02, 0.93],
  },
  colors: {
    IDLE: "#868e96", INPUT_RECEIVED: "#4dabf7", INTENT_EXTRACTION: "#66d9e8", CONTEXT_ANALYSIS: "#38d9a9",
    AMBIGUITY_DETECTION: "#ffd43b", CLARIFICATION_REQUIRED: "#ffa94d", HUMAN_REVIEW: "#c0eb3f",
    PROMPT_COMPILATION: "#9775fa", VALIDATION: "#748ffc", SIMULATION: "#da77f2", READY_TO_EXPORT: "#69db7c",
    EXPORTED: "#51cf66", ERROR: "#ff4d6d", CANCELLED: "#adb5bd",
  },
};

/** The machine as it was after `count` events of its log. */
export function subjectAt(log: readonly CitripioLogEntry[], count: number, id: string): FsmSubject<CitripioState> {
  const seen = log.slice(0, count);
  const last = seen.at(-1) ?? null;
  return {
    id, state: last?.to ?? log[0]?.from ?? "IDLE", transitions: transitionCounts(seen),
    lastTransition: last && { from: last.from, event: last.event, to: last.to, t: last.seq },
  };
}
