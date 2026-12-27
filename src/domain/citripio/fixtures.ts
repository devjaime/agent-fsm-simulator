import { analyzeOffline } from "./heuristics";
import { approve, resolveAssumption, type AnalysisRequest } from "./spec";
import type { IntentSpecification } from "./types";

/** Shared by the tests: reproducible requests and specifications. */
export function request(input: string, over: Partial<AnalysisRequest> = {}): AnalysisRequest {
  return { id: "cit-test", input, additionalContext: "", imports: [], language: "auto", taskType: "auto", targetHarness: "claude-code", ...over };
}

export const analyze = (input: string, over?: Partial<AnalysisRequest>) => analyzeOffline(request(input, over));

/** Approves the intent and confirms every assumption. */
export function confirmAll(spec: IntentSpecification): IntentSpecification {
  return spec.assumptions.reduce((s, a) => resolveAssumption(s, a.id, true), approve(spec));
}
