import { describe, expect, it } from "vitest";
import { EXAMPLES } from "./examples";
import { replay } from "./fsm";
import { clearHistory, historyEnabled, loadHistory, saveHistory, setHistoryEnabled } from "./history";
import { buildPackage } from "./package";
import type { FetchLike } from "./providers/http";
import { CitripioSession } from "./session";
import { openQuestions, resolveAssumption, setList } from "./spec";

const e = EXAMPLES[5];
function make(fetchFn?: FetchLike) {
  let clock = 0;
  const s = new CitripioSession({ now: () => (clock += 10), newId: () => "cit-1", fetchFn });
  return s;
}
async function analyzed(input = e.input) {
  const s = make();
  s.setDraft({ input });
  await s.analyze();
  return s;
}
const stateOf = (s: CitripioSession) => s.getState().machine.state;
async function ready() {
  const s = await analyzed();
  s.answer(e.answers);
  s.edit((x) => x.assumptions.reduce((y, a) => resolveAssumption(y, a.id, true), x));
  s.approve();
  return s;
}

describe("session", () => {
  it("completes the whole flow offline and leaves a replayable log", async () => {
    const s = await analyzed();
    expect(stateOf(s)).toBe("CLARIFICATION_REQUIRED");
    expect(s.getState().spec!.status).toBe("needs_clarification");
    const done = await ready();
    expect(stateOf(done)).toBe("READY_TO_EXPORT");
    expect(done.getState()).toMatchObject({ validation: { valid: true }, spec: { status: "validated" } });
    done.markExported();
    expect(stateOf(done)).toBe("EXPORTED");
    expect(replay(done.getState().machine.log).at(-1)).toBe("EXPORTED");
  });

  it("does not validate an approval with blocking points open, but lets the draft out", async () => {
    const s = await analyzed();
    s.skipQuestions();
    s.approve();
    expect(stateOf(s)).toBe("HUMAN_REVIEW");
    expect(s.getState().validation!.valid).toBe(false);
    s.markExported();
    expect(stateOf(s)).toBe("EXPORTED");
    expect(s.getState().spec!.status).not.toBe("exported");
  });

  it("shows a live preview and marks the compiled prompt stale after an edit", async () => {
    const s = await ready();
    const before = s.prompt()!;
    s.edit((x) => setList(x, "constraints", [...x.constraints, "No agregues dependencias."]));
    expect(stateOf(s)).toBe("HUMAN_REVIEW");
    expect(s.getState().compiled).toBeNull();
    expect(s.prompt()!.markdown).toContain("No agregues dependencias.");
    s.approve();
    s.restore(0);
    expect(s.prompt()!.markdown).toBe(before.markdown);
    // The old version lacks the new constraint, so it does not pass.
    expect(s.getState().validation!.valid).toBe(false);
  });

  it("validates manual edits and keeps previous versions", async () => {
    const s = await ready();
    const original = s.prompt()!.markdown;
    s.editPrompt(`${original}\nExtra.\n`);
    expect(s.getState()).toMatchObject({ compiled: { engine: "user" }, validation: { valid: true } });
    s.editPrompt("Otra cosa.");
    expect(s.getState().validation!.valid).toBe(false);
    s.restore(0);
    expect(s.prompt()!.markdown).toBe(original);
    expect(stateOf(s)).toBe("READY_TO_EXPORT");
  });

  it("recompiles when the mode changes and stops at the limit", async () => {
    const s = await ready();
    s.setLimits({ maxRegenerations: 1 });
    s.setMode("preserve");
    expect(s.prompt()!.mode).toBe("preserve");
    s.setMode("optimize");
    expect(s.getState()).toMatchObject({ mode: "preserve", error: { code: "limit", detail: "regenerate" } });
  });

  it("survives a provider error and retries", async () => {
    let calls = 0;
    const s = make(async () => {
      calls++;
      throw new TypeError("Failed to fetch");
    });
    s.setProvider("openai");
    s.setProviderSettings("openai", { apiKey: "k" });
    s.setDraft({ input: e.input });
    await s.analyze();
    expect(s.getState()).toMatchObject({ machine: { state: "ERROR" }, error: { code: "network" } });
    await s.analyze();
    expect(calls).toBe(2);
    expect(s.getState().machine.counters.retries).toBe(1);
    s.setProvider("offline");
    await s.analyze();
    expect(stateOf(s)).toBe("CLARIFICATION_REQUIRED");
  });

  it("cancels a call and ignores its late answer", async () => {
    let finish = (_: Response) => {};
    const s = make(() => new Promise((resolve) => (finish = resolve)));
    s.setProvider("custom");
    s.setProviderSettings("custom", { baseUrl: "https://ai.example" });
    s.setDraft({ input: e.input });
    const run = s.analyze();
    s.cancel();
    expect(stateOf(s)).toBe("CANCELLED");
    finish(new Response("{}"));
    await run;
    expect(s.getState()).toMatchObject({ machine: { state: "CANCELLED" }, spec: null, error: null });
  });

  it("sends redacted and anonymized text, and restores it in the result", async () => {
    let body = "";
    const key = `sk-${"proj"}-${"b2".repeat(12)}`;
    const s = make(async (_u, init) => {
      body = String(init.body);
      return new Response(JSON.stringify({
        language: "es", taskType: "general", primaryIntent: "Avisar a [EMAIL_1]", statements: [], assumptions: [], missingContext: [], ambiguities: [], risks: [],
      }));
    });
    s.setProvider("custom");
    s.setProviderSettings("custom", { baseUrl: "https://ai.example" });
    const input = `Avisa a ana@example.com con la clave ${key}`;
    s.setDraft({ input });
    const preview = s.outgoing("analyze", { redact: true, anonymize: true })!;
    await s.analyze({ redact: true, anonymize: true });
    expect(body).toBe(JSON.stringify(preview.body));
    expect(preview.anonymized).toBe(1);
    expect(body).not.toContain("ana@example.com");
    expect(body).not.toContain(key);
    expect(s.getState().spec).toMatchObject({ primaryIntent: "Avisar a ana@example.com", originalInput: input });
  });

  it("imports an answer in manual mode and explains a bad one", async () => {
    const s = make();
    s.setProvider("manual");
    s.setDraft({ input: e.input });
    expect(s.importAnswer("no json here")).toBe(false);
    expect(s.getState()).toMatchObject({ machine: { state: "IDLE" }, error: { code: "invalid_response" } });
    expect(s.importAnswer(JSON.stringify({ language: "es", taskType: "software", primaryIntent: "Mejorar", statements: [], assumptions: [], missingContext: [], ambiguities: [], risks: [] }))).toBe(true);
    expect(stateOf(s)).toBe("HUMAN_REVIEW");
  });

  it("anonymizes the manual request and restores the answer", () => {
    const s = make();
    const o = { redact: true, anonymize: true };
    s.setProvider("manual");
    s.setDraft({ input: "Avisa a ana@example.com" });
    expect(s.manualText(o)).toContain("[EMAIL_1]");
    expect(s.manualText(o)).not.toContain("ana@example.com");
    s.importAnswer(JSON.stringify({ language: "es", taskType: "general", primaryIntent: "Avisar a [EMAIL_1]", statements: [], assumptions: [], missingContext: [], ambiguities: [], risks: [] }), o);
    expect(s.getState().spec!.primaryIntent).toBe("Avisar a ana@example.com");
  });

  it("reopens a package in review with everything it had", async () => {
    const s = await ready();
    s.editPrompt(`${s.prompt()!.markdown}\nNota.\n`);
    const { spec, compiled } = s.getState();
    const other = make();
    expect(await other.importFile(buildPackage({ spec: spec!, prompt: compiled!, harnesses: [], createdAt: "2026-12-26T00:00:00.000Z" }))).toBe(true);
    expect(stateOf(other)).toBe("HUMAN_REVIEW");
    expect(other.prompt()).toEqual(compiled);
    expect({ ...other.getState().spec, status: "x" }).toEqual({ ...spec, status: "x" });
    expect(openQuestions(other.getState().initial!).length).toBeGreaterThan(0);
    expect(await other.importFile(new TextEncoder().encode("nope"))).toBe(false);
    expect(other.getState().error!.code).toBe("file");
  });

  it("keeps keys out of the observable state", () => {
    const s = make();
    s.setProviderSettings("openai", { apiKey: "secret-value" });
    expect(JSON.stringify(s.getState())).not.toContain("secret-value");
    expect(s.providerSettings("openai").apiKey).toBe("secret-value");
    s.forgetKeys();
    expect(s.providerSettings("openai").apiKey).toBe("");
  });
});

describe("history", () => {
  it("writes nothing until enabled, redacts, and deletes everything", async () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    const key = `sk-${"proj"}-${"b2".repeat(12)}`;
    const s = await analyzed(`Fix the login with ${key}`);
    const entry = { id: "a", savedAt: "2026-12-26", spec: s.getState().spec!, prompt: s.prompt() };
    saveHistory(store, entry);
    expect(data.size).toBe(0);
    setHistoryEnabled(store, true);
    saveHistory(store, entry);
    saveHistory(store, entry);
    expect(loadHistory(store)).toHaveLength(1);
    expect([...data.values()].join()).not.toContain(key);
    clearHistory(store);
    expect(loadHistory(store)).toEqual([]);
    setHistoryEnabled(store, false);
    expect([historyEnabled(store), data.size]).toEqual([false, 0]);
  });
});
