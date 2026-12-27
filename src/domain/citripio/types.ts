/**
 * Citripio's canonical model. It knows nothing about React, AI providers, models or target
 * harnesses: those are adapters around it.
 *
 * Invariant: the plain string lists (objectives, constraints, dependencies, acceptanceCriteria,
 * expectedOutput) only hold what the user stated or explicitly accepted. Anything a model or the
 * heuristic engine proposes lives in `suggestions` or `assumptions` until the user confirms it.
 */
export const SCHEMA_VERSION = "1.0.0";

export const TASK_TYPES = [
  "software", "bugfix", "architecture", "research", "business", "content", "data", "general", "custom",
] as const;
export type TaskTypeId = (typeof TASK_TYPES)[number];

export const HARNESS_TARGETS = [
  "claude-code", "codex", "gemini-cli", "opencode", "copilot", "cursor",
  "generic-markdown", "generic-json", "generic-yaml", "agent-skills",
] as const;
export type HarnessTarget = (typeof HARNESS_TARGETS)[number];

export const COMPILE_MODES = ["preserve", "clarify", "optimize", "specification"] as const;
export type CompileMode = (typeof COMPILE_MODES)[number];

export type Impact = "low" | "medium" | "high";

export const INTENT_STATUSES = [
  "draft", "analyzing", "needs_clarification", "ready", "compiled", "validated", "exported", "error",
] as const;
export type IntentStatus = (typeof INTENT_STATUSES)[number];

export type ContextSource = "user" | "imported" | "inferred";

export interface ContextItem {
  id: string;
  content: string;
  source: ContextSource;
  confirmed: boolean;
}

export interface Assumption {
  id: string;
  description: string;
  impact: Impact;
  confirmed: boolean;
}

/** Where the answer to a question (or an accepted suggestion) is stored. */
export const LIST_FIELDS = ["objectives", "constraints", "dependencies", "acceptanceCriteria", "expectedOutput"] as const;
export type ListField = (typeof LIST_FIELDS)[number];
export type AnswerTarget = ListField | "context";

export type Resolution = "open" | "answered" | "delegated" | "dismissed";

export interface MissingContext {
  id: string;
  /** Short label, e.g. "Error message". */
  topic: string;
  description: string;
  question: string;
  target: AnswerTarget;
  blocking: boolean;
  resolution: Resolution;
  answer: string | null;
}

export type AmbiguityKind = "reference" | "vague" | "contradiction" | "scope";

export interface Ambiguity {
  id: string;
  kind: AmbiguityKind;
  /** The words of the user that can be read in more than one way. */
  text: string;
  description: string;
  question: string;
  blocking: boolean;
  resolution: Resolution;
  answer: string | null;
}

export interface Risk {
  id: string;
  description: string;
  severity: Impact;
}

/** Something inferred that the user has not accepted yet. */
export interface Suggestion {
  id: string;
  field: ListField;
  content: string;
  status: "pending" | "rejected";
}

export type UserVerdict = "yes" | "partly" | "no";

export interface IntentSpecification {
  schemaVersion: string;
  id: string;
  originalInput: string;
  language: string;
  taskType: string;
  primaryIntent: string;
  /** False while the primary intent is an interpretation the user has not approved. */
  primaryIntentConfirmed: boolean;
  objectives: string[];
  context: ContextItem[];
  constraints: string[];
  assumptions: Assumption[];
  missingContext: MissingContext[];
  ambiguities: Ambiguity[];
  dependencies: string[];
  risks: Risk[];
  acceptanceCriteria: string[];
  expectedOutput: string[];
  suggestions: Suggestion[];
  /** Text of the questions still open. Derived from missingContext and ambiguities. */
  clarificationQuestions: string[];
  targetHarness: string;
  status: IntentStatus;
  /** Does the result say what the user meant? Only the user can set it. */
  userVerdict: UserVerdict | null;
}

export interface CompiledPrompt {
  mode: CompileMode;
  markdown: string;
  /** Who wrote it: "citripio" (deterministic compiler), a provider id, or "user" after a manual edit. */
  engine: string;
  /** True when blocking questions were open at compile time. */
  draft: boolean;
}

export type Severity = "error" | "warning";

export interface ValidationIssue {
  code: string;
  severity: Severity;
  detail: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}
