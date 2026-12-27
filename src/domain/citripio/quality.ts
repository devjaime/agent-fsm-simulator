import { droppedItems, KEEP_THRESHOLD } from "./compile";
import { ACTION } from "./lexicon";
import { blockers, openQuestions } from "./spec";
import { coverage, estimateTokens, fold } from "./text";
import type { CompiledPrompt, IntentSpecification } from "./types";

/**
 * A checklist, not a score. Each dimension reports how many of its criteria are met and the
 * evidence for each. The counts say nothing about how likely an agent is to succeed.
 */
export const QUALITY_DIMENSIONS = [
  "clarity", "completeness", "contextCoverage", "constraintCoverage", "verifiability", "intentPreservation", "tokenEfficiency", "unresolvedAmbiguities",
] as const;
export type QualityDimensionId = (typeof QUALITY_DIMENSIONS)[number];

export interface QualityCriterion {
  id: string;
  /** Null when it cannot be judged yet (no compiled prompt, or only the user can tell). */
  met: boolean | null;
  /** Quotes and counts taken from the specification or the prompt. */
  evidence: string[];
}

export interface QualityDimension {
  id: QualityDimensionId;
  criteria: QualityCriterion[];
  met: number;
  judged: number;
}

/** Something a person or a test could observe: a number, or a verb of result. */
const OBSERVABLE = /\d|\b(muestra|devuelve|abre|pasa|falla|reproduce|carga|guarda|envia|aparece|responde|test|prueba|show|return|open|pass|fail|reproduc|load|save|send|appear|respond)/;

export function evaluateQuality(spec: IntentSpecification, prompt: CompiledPrompt | null): QualityDimension[] {
  const c = (id: string, met: boolean | null, evidence: readonly string[] = []): QualityCriterion => ({ id, met, evidence: evidence.filter(Boolean).slice(0, 6) });
  const open = openQuestions(spec);
  const of = (kind: string) => spec.ambiguities.filter((a) => a.resolution === "open" && a.kind === kind).map((a) => a.text);
  const missing = spec.missingContext.filter((m) => m.resolution === "open");
  const dropped = prompt ? droppedItems(spec, prompt.markdown) : [];
  const stated = spec.context.filter((x) => x.confirmed);
  const lostContext = prompt ? stated.filter((x) => coverage(x.content, prompt.markdown) < KEEP_THRESHOLD).map((x) => x.content.slice(0, 120)) : [];
  const lines = (prompt?.markdown ?? "").split("\n").map((l) => fold(l).replace(/[^\p{L}\p{N} ]/gu, "").trim()).filter((l) => l.length > 20);
  const repeated = [...new Set(lines.filter((l, i) => lines.indexOf(l) !== i))];
  const observable = spec.acceptanceCriteria.filter((x) => OBSERVABLE.test(fold(x)));

  const all: Record<QualityDimensionId, QualityCriterion[]> = {
    clarity: [
      c("hasIntent", spec.primaryIntent !== "", [spec.primaryIntent]),
      c("startsWithAction", spec.primaryIntent !== "" && ACTION.test(fold(spec.primaryIntent)), [spec.primaryIntent]),
      c("noOpenReferences", of("reference").length === 0, of("reference")),
      c("noVagueWords", of("vague").length === 0, of("vague")),
    ],
    completeness: [
      c("nothingBlockingMissing", !missing.some((m) => m.blocking), missing.filter((m) => m.blocking).map((m) => m.topic)),
      c("hasOutcome", spec.expectedOutput.length + spec.acceptanceCriteria.length > 0, [...spec.expectedOutput, ...spec.acceptanceCriteria]),
      c("hasLimits", spec.constraints.length > 0, spec.constraints),
    ],
    contextCoverage: [
      c("hasContext", stated.length > 0, stated.map((x) => x.content.slice(0, 120))),
      c("noContextGaps", missing.length === 0, missing.map((m) => m.topic)),
      c("contextInPrompt", prompt ? lostContext.length === 0 : null, lostContext),
    ],
    constraintCoverage: [
      c("hasConstraints", spec.constraints.length > 0, spec.constraints),
      c("constraintsInPrompt", prompt && spec.constraints.length ? !dropped.some((d) => d.field === "constraints") : null, dropped.filter((d) => d.field === "constraints").map((d) => d.text)),
      c("noContradictions", of("contradiction").length === 0, of("contradiction")),
    ],
    verifiability: [
      c("hasCriteria", spec.acceptanceCriteria.length > 0, spec.acceptanceCriteria),
      c("observableCriteria", spec.acceptanceCriteria.length ? observable.length === spec.acceptanceCriteria.length : null, spec.acceptanceCriteria.filter((x) => !observable.includes(x))),
      c("criteriaInPrompt", prompt && spec.acceptanceCriteria.length ? !dropped.some((d) => d.field === "acceptanceCriteria") : null, dropped.filter((d) => d.field === "acceptanceCriteria").map((d) => d.text)),
    ],
    intentPreservation: [
      c("intentConfirmed", spec.primaryIntentConfirmed, [spec.primaryIntent]),
      c("nothingDropped", prompt ? dropped.length === 0 : null, dropped.map((d) => d.text)),
      c("userAgrees", spec.userVerdict === null ? null : spec.userVerdict === "yes", []),
    ],
    tokenEfficiency: [
      c("noRepetition", prompt ? repeated.length === 0 : null, repeated),
      // Only reported: a longer prompt is neither better nor worse by itself.
      c("size", null, prompt ? [`${estimateTokens(spec.originalInput)} → ${estimateTokens(prompt.markdown)} tokens`] : []),
    ],
    unresolvedAmbiguities: [
      c("noBlockingQuestions", !open.some((q) => q.item.blocking), open.filter((q) => q.item.blocking).map((q) => q.item.question)),
      c("noOptionalQuestions", !open.some((q) => !q.item.blocking), open.filter((q) => !q.item.blocking).map((q) => q.item.question)),
      c("noCriticalAssumptions", !blockers(spec).some((b) => b.kind === "assumption"), blockers(spec).filter((b) => b.kind === "assumption").map((b) => b.text)),
    ],
  };
  return QUALITY_DIMENSIONS.map((id) => ({
    id, criteria: all[id],
    met: all[id].filter((x) => x.met === true).length,
    judged: all[id].filter((x) => x.met !== null).length,
  }));
}
