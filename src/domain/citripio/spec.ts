import { fold, uniq, wordingFor } from "./text";
import { NON_ANSWER } from "./lexicon";
import {
  SCHEMA_VERSION, type Ambiguity, type Assumption, type ContextItem, type IntentSpecification, type ListField, type MissingContext,
} from "./types";

/** What the user hands to an analyzer, whichever it is. */
export interface AnalysisRequest {
  id: string;
  input: string;
  additionalContext: string;
  imports: readonly { name: string; content: string }[];
  /** "auto" or a BCP 47 tag. */
  language: string;
  /** "auto" or a task type. */
  taskType: string;
  targetHarness: string;
}

/** Asking more than this at once makes people skip the questions. */
export const MAX_QUESTIONS = 5;

export type Question = { source: "missing"; item: MissingContext } | { source: "ambiguity"; item: Ambiguity };

export function openQuestions(spec: IntentSpecification): Question[] {
  const all: Question[] = [
    ...spec.ambiguities.map((item): Question => ({ source: "ambiguity", item })),
    ...spec.missingContext.map((item): Question => ({ source: "missing", item })),
  ];
  return all.filter((q) => q.item.resolution === "open").sort((a, b) => Number(b.item.blocking) - Number(a.item.blocking));
}

export interface Blocker {
  id: string;
  kind: "question" | "assumption";
  text: string;
}

/** What has to be confirmed by a person before the prompt can count as validated. */
export function blockers(spec: IntentSpecification): Blocker[] {
  return [
    ...openQuestions(spec).filter((q) => q.item.blocking).map((q): Blocker => ({ id: q.item.id, kind: "question", text: q.item.question })),
    ...spec.assumptions.filter((a) => a.impact === "high" && !a.confirmed).map((a): Blocker => ({ id: a.id, kind: "assumption", text: a.description })),
  ];
}

export function pendingAssumptions(spec: IntentSpecification): string[] {
  return spec.assumptions.filter((a) => !a.confirmed).map((a) => a.description);
}

/** Recomputes the derived question list. Call it after every change to a specification. */
export function sync(spec: IntentSpecification): IntentSpecification {
  return { ...spec, clarificationQuestions: openQuestions(spec).slice(0, MAX_QUESTIONS).map((q) => q.item.question) };
}

/** A specification with the user's material and no interpretation yet. */
export function baseSpecification(req: AnalysisRequest, language: string, taskType: string): IntentSpecification {
  const context: ContextItem[] = [];
  if (req.additionalContext.trim()) context.push({ id: "extra", content: req.additionalContext.trim(), source: "user", confirmed: true });
  req.imports.forEach((f, i) => context.push({ id: `import-${i + 1}`, content: `${f.name}\n${f.content.trim()}`, source: "imported", confirmed: true }));
  return {
    schemaVersion: SCHEMA_VERSION, id: req.id, originalInput: req.input, language, taskType,
    primaryIntent: "", primaryIntentConfirmed: false,
    objectives: [], context, constraints: [], assumptions: [], missingContext: [], ambiguities: [], dependencies: [], risks: [],
    acceptanceCriteria: [], expectedOutput: [], suggestions: [], clarificationQuestions: [],
    targetHarness: req.targetHarness, status: "draft", userVerdict: null,
  };
}

export type Answer = { kind: "answer"; text: string } | { kind: "delegate" } | { kind: "dismiss" };

export function isNonAnswer(text: string): boolean {
  const t = fold(text.trim());
  return t.length < 2 || NON_ANSWER.test(t);
}

/**
 * Applies the user's answers. An empty or evasive answer leaves its question open, and a
 * blocking question cannot be dismissed: only answered or explicitly left to the agent.
 */
export function applyAnswers(spec: IntentSpecification, answers: Readonly<Record<string, Answer>>): IntentSpecification {
  const next: IntentSpecification = { ...spec, context: [...spec.context] };
  const es = wordingFor(spec.language) === "es";
  const lists: Partial<Record<ListField, string[]>> = {};
  const settle = <T extends MissingContext | Ambiguity>(item: T, label: string, target: ListField | "context"): T => {
    const a = Object.hasOwn(answers, item.id) ? answers[item.id] : undefined;
    if (!a || item.resolution !== "open") return item;
    if (a.kind === "dismiss") return item.blocking ? item : { ...item, resolution: "dismissed" };
    if (a.kind === "delegate") {
      next.context.push({ id: `answer-${item.id}`, content: `${label}: ${es ? "el usuario deja esta decisión al agente." : "the user leaves this decision to the agent."}`, source: "user", confirmed: true });
      return { ...item, resolution: "delegated" };
    }
    if (isNonAnswer(a.text)) return item;
    const text = a.text.trim();
    if (target === "context") next.context.push({ id: `answer-${item.id}`, content: `${label}: ${text}`, source: "user", confirmed: true });
    else (lists[target] ??= [...spec[target]]).push(text);
    return { ...item, resolution: "answered", answer: text };
  };
  next.ambiguities = spec.ambiguities.map((x) => settle(x, `"${x.text}"`, "context"));
  next.missingContext = spec.missingContext.map((x) => settle(x, x.topic, x.target));
  for (const [field, values] of Object.entries(lists)) next[field as ListField] = uniq(values);
  return sync(next);
}

// ------------------------------------------------------------------ edits made in the review

export function setPrimaryIntent(spec: IntentSpecification, text: string): IntentSpecification {
  return { ...spec, primaryIntent: text.trim(), primaryIntentConfirmed: true };
}

export function setList(spec: IntentSpecification, field: ListField, values: readonly string[]): IntentSpecification {
  return { ...spec, [field]: uniq(values.map((v) => v.trim())) };
}

export function resolveSuggestion(spec: IntentSpecification, id: string, accept: boolean): IntentSpecification {
  const s = spec.suggestions.find((x) => x.id === id);
  if (!s) return spec;
  if (!accept) return { ...spec, suggestions: spec.suggestions.map((x) => (x.id === id ? { ...x, status: "rejected" } : x)) };
  return { ...spec, suggestions: spec.suggestions.filter((x) => x.id !== id), [s.field]: uniq([...spec[s.field], s.content]) };
}

/** Confirming turns an inference into a fact; rejecting removes it. */
export function resolveAssumption(spec: IntentSpecification, id: string, accept: boolean): IntentSpecification {
  const assumptions = accept
    ? spec.assumptions.map((a): Assumption => (a.id === id ? { ...a, confirmed: true } : a))
    : spec.assumptions.filter((a) => a.id !== id);
  return { ...spec, assumptions };
}

export function editAssumption(spec: IntentSpecification, id: string, description: string): IntentSpecification {
  const text = description.trim();
  if (!text) return resolveAssumption(spec, id, false);
  return { ...spec, assumptions: spec.assumptions.map((a) => (a.id === id ? { ...a, description: text, confirmed: true } : a)) };
}

export function resolveContext(spec: IntentSpecification, id: string, accept: boolean): IntentSpecification {
  const context = accept ? spec.context.map((c) => (c.id === id ? { ...c, confirmed: true } : c)) : spec.context.filter((c) => c.id !== id);
  return { ...spec, context };
}

export function editContext(spec: IntentSpecification, id: string, content: string): IntentSpecification {
  const text = content.trim();
  if (!text) return resolveContext(spec, id, false);
  return { ...spec, context: spec.context.map((c) => (c.id === id ? { ...c, content: text, source: "user", confirmed: true } : c)) };
}

/** Approving the review means the user read the main intent and agrees with it. */
export function approve(spec: IntentSpecification): IntentSpecification {
  return { ...spec, primaryIntentConfirmed: true };
}
