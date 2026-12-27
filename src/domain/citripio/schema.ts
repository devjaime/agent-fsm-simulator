import { INTENT_STATUSES, LIST_FIELDS, SCHEMA_VERSION, type AmbiguityKind, type Impact, type IntentSpecification, type Resolution } from "./types";

export const INTENT_SCHEMA_ID = "urn:citripio:intent-specification:1";
export const IMPACTS: readonly Impact[] = ["low", "medium", "high"];
const RESOLUTIONS: readonly Resolution[] = ["open", "answered", "delegated", "dismissed"];
export const AMBIGUITY_KINDS: readonly AmbiguityKind[] = ["reference", "vague", "contradiction", "scope"];

/** The JSON Schema subset this project writes, and the only one `validate` understands. */
export interface JsonSchema {
  $schema?: string;
  $id?: string;
  title?: string;
  description?: string;
  type?: string | string[];
  enum?: readonly (string | number | null)[];
  const?: string | number;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  maxItems?: number;
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: readonly string[];
  additionalProperties?: boolean;
}

/** Generous for a human instruction plus imported notes, small enough to keep the page responsive. */
export const MAX_TEXT = 200_000;
const MAX_LINE = 20_000;
const MAX_ITEMS = 500;

const text = (description?: string, maxLength = MAX_LINE): JsonSchema => ({ type: "string", maxLength, ...(description ? { description } : {}) });
const bool: JsonSchema = { type: "boolean" };
const list = (items: JsonSchema, description?: string): JsonSchema => ({ type: "array", maxItems: MAX_ITEMS, items, ...(description ? { description } : {}) });
const oneOf = (values: readonly string[]): JsonSchema => ({ type: "string", enum: values });
const object = (properties: Record<string, JsonSchema>, description?: string): JsonSchema => ({
  type: "object", additionalProperties: false, required: Object.keys(properties), properties, ...(description ? { description } : {}),
});
const answer: JsonSchema = { type: ["string", "null"], maxLength: MAX_LINE };

export const INTENT_JSON_SCHEMA: JsonSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: INTENT_SCHEMA_ID,
  title: "IntentSpecification",
  ...object({
    schemaVersion: { type: "string", pattern: "^1\\.\\d+\\.\\d+$", description: `Semantic version of this schema. Current: ${SCHEMA_VERSION}.` },
    id: { type: "string", minLength: 1, maxLength: 200 },
    originalInput: text("The user's words, unchanged.", MAX_TEXT),
    language: { type: "string", minLength: 2, maxLength: 35, description: "BCP 47 language tag, or \"und\"." },
    taskType: { type: "string", minLength: 1, maxLength: 80 },
    primaryIntent: text(),
    primaryIntentConfirmed: bool,
    objectives: list(text(), "Stated or accepted by the user."),
    context: list(object({ id: text(), content: text(undefined, MAX_TEXT), source: oneOf(["user", "imported", "inferred"]), confirmed: bool })),
    constraints: list(text(), "Stated or accepted by the user."),
    assumptions: list(object({ id: text(), description: text(), impact: oneOf(IMPACTS), confirmed: bool }), "Inferences. A fact only once confirmed is true."),
    missingContext: list(object({
      id: text(), topic: text(), description: text(), question: text(),
      target: oneOf([...LIST_FIELDS, "context"]), blocking: bool, resolution: oneOf(RESOLUTIONS), answer,
    })),
    ambiguities: list(object({
      id: text(), kind: oneOf(AMBIGUITY_KINDS), text: text(), description: text(), question: text(),
      blocking: bool, resolution: oneOf(RESOLUTIONS), answer,
    })),
    dependencies: list(text()),
    risks: list(object({ id: text(), description: text(), severity: oneOf(IMPACTS) })),
    acceptanceCriteria: list(text(), "Stated or accepted by the user."),
    expectedOutput: list(text()),
    suggestions: list(object({ id: text(), field: oneOf(LIST_FIELDS), content: text(), status: oneOf(["pending", "rejected"]) }), "Inferred items the user has not accepted."),
    clarificationQuestions: list(text()),
    targetHarness: { type: "string", minLength: 1, maxLength: 80 },
    status: oneOf(INTENT_STATUSES),
    userVerdict: { type: ["string", "null"], enum: ["yes", "partly", "no", null] },
  }),
};

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

/** Validates a value and returns readable errors ("$.objectives[0]: expected string, got number"). */
export function validate(schema: JsonSchema, value: unknown, path = "$", errors: string[] = []): string[] {
  if (errors.length >= 20) return errors;
  const actual = typeOf(value);
  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowed.some((t) => t === actual || (t === "number" && actual === "integer"))) {
      errors.push(`${path}: expected ${allowed.join(" or ")}, got ${actual}`);
      return errors;
    }
  }
  if (schema.const !== undefined && value !== schema.const) errors.push(`${path}: must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value as string)) errors.push(`${path}: must be one of ${schema.enum.join(", ")}`);
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: is too short`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path}: is longer than ${schema.maxLength} characters`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value)) errors.push(`${path}: does not match ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: has more than ${schema.maxItems} items`);
    else if (schema.items) value.forEach((x, i) => validate(schema.items!, x, `${path}[${i}]`, errors));
  } else if (actual === "object") {
    const o = value as Record<string, unknown>;
    for (const key of schema.required ?? []) if (!Object.hasOwn(o, key)) errors.push(`${path}.${key}: is missing`);
    for (const [key, v] of Object.entries(o)) {
      const sub = schema.properties && Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined;
      if (sub) validate(sub, v, `${path}.${key}`, errors);
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: is not allowed`);
    }
  }
  return errors;
}

export class SchemaError extends Error {
  readonly errors: string[];
  constructor(what: string, errors: string[]) {
    super(`${what}: ${errors.slice(0, 3).join("; ")}`);
    this.name = "SchemaError";
    this.errors = errors;
  }
}

/** Checks untrusted JSON against the canonical schema, or throws with the reasons. */
export function parseIntentSpecification(raw: unknown): IntentSpecification {
  const errors = validate(INTENT_JSON_SCHEMA, raw);
  if (errors.length) throw new SchemaError("Invalid IntentSpecification", errors);
  return structuredClone(raw) as IntentSpecification;
}
