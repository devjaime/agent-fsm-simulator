import { describe, expect, it } from "vitest";
import {
  can, CITRIPIO_STATES, CITRIPIO_TRANSITIONS, createMachine, dispatch, InvalidTransitionError, LimitReachedError,
  nextCitripioState, replay, type CitripioEvent, type CitripioMachine,
} from "./fsm";

const run = (events: CitripioEvent[], m: CitripioMachine = createMachine()) => events.reduce((s, e, i) => dispatch(s, e, i * 10), m);
const TO_QUESTIONS: CitripioEvent[] = ["submit", "analyze", "extracted", "context_ready", "questions_found"];
const TO_REVIEW: CitripioEvent[] = ["submit", "analyze", "extracted", "context_ready", "no_questions"];

describe("Citripio FSM", () => {
  it("goes from an idea to an exported package", () => {
    const m = run([...TO_QUESTIONS, "answer", "context_ready", "no_questions", "approve", "compiled", "valid", "simulate", "simulated", "export"]);
    expect(m.state).toBe("EXPORTED");
    expect(m.log).toHaveLength(14);
  });

  it("rejects undeclared transitions", () => {
    expect(() => dispatch(createMachine(), "export")).toThrow(InvalidTransitionError);
    expect(() => run([...TO_QUESTIONS, "approve"])).toThrow(/CLARIFICATION_REQUIRED --approve/);
    // A blocked validation never leads straight to a validated export.
    expect(nextCitripioState("HUMAN_REVIEW", "export")).toBeNull();
    expect(nextCitripioState("VALIDATION", "blocked")).toBe("HUMAN_REVIEW");
  });

  it("declares one target per state and event, and reaches every state", () => {
    const keys = CITRIPIO_TRANSITIONS.map((t) => `${t.from}|${t.event}`);
    expect(new Set(keys).size).toBe(keys.length);
    const seen = new Set(["IDLE"]);
    for (let grew = true; grew; ) {
      const before = seen.size;
      for (const t of CITRIPIO_TRANSITIONS) if (seen.has(t.from)) seen.add(t.to);
      grew = seen.size > before;
    }
    expect([...seen].sort()).toEqual([...CITRIPIO_STATES].sort());
  });

  it("stops the clarify, retry and regenerate cycles at their limits", () => {
    let m = run(TO_QUESTIONS, createMachine(0, { maxClarifications: 1, maxRetries: 1, maxRegenerations: 1 }));
    m = run(["answer", "context_ready", "questions_found"], m);
    expect(can(m, "answer")).toBe(false);
    expect(() => dispatch(m, "answer")).toThrow(LimitReachedError);
    m = run(["skip_questions", "regenerate", "compiled", "blocked"], m);
    expect(() => dispatch(m, "regenerate")).toThrow(LimitReachedError);
    m = run(["submit", "analyze", "fail", "retry", "analyze", "fail"], m);
    expect(() => dispatch(m, "retry")).toThrow(LimitReachedError);
    // A new input starts with fresh counters.
    expect(can(run(["submit", "analyze", "fail"], m), "retry")).toBe(true);
  });

  it("cancels any work in progress and can start again", () => {
    const m = run(["submit", "analyze", "cancel"]);
    expect(m.state).toBe("CANCELLED");
    expect(run(["submit"], m).state).toBe("INPUT_RECEIVED");
  });

  it("replays a log and detects one that was altered", () => {
    const m = run([...TO_REVIEW, "approve", "compiled", "valid"]);
    expect(replay(m.log).at(-1)).toBe("READY_TO_EXPORT");
    const forged = m.log.map((e) => (e.event === "no_questions" ? { ...e, to: "READY_TO_EXPORT" as const } : e));
    expect(() => replay(forged)).toThrow(InvalidTransitionError);
  });
});
