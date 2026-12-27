import { describe, expect, it } from "vitest";
import { EXAMPLES } from "./examples";
import { analyze } from "./fixtures";
import { INTENT_JSON_SCHEMA, parseIntentSpecification } from "./schema";
import { applyAnswers } from "./spec";

describe("IntentSpecification schema", () => {
  it("accepts everything the offline engine produces, before and after answering", () => {
    for (const e of EXAMPLES) {
      const s = analyze(e.input);
      expect(parseIntentSpecification(s)).toEqual(s);
      expect(parseIntentSpecification(JSON.parse(JSON.stringify(applyAnswers(s, e.answers))))).toBeTruthy();
    }
  });

  it("lists every property as required and closes every object", () => {
    const s = analyze(EXAMPLES[0].input);
    expect([...INTENT_JSON_SCHEMA.required!].sort()).toEqual(Object.keys(s).sort());
    expect(INTENT_JSON_SCHEMA.additionalProperties).toBe(false);
  });

  it("rejects missing, extra, mistyped and oversized values with a path", () => {
    const s = analyze(EXAMPLES[0].input);
    const { primaryIntent: _, ...missing } = s;
    expect(() => parseIntentSpecification(missing)).toThrow(/\$\.primaryIntent: is missing/);
    expect(() => parseIntentSpecification({ ...s, evil: 1 })).toThrow(/\$\.evil: is not allowed/);
    expect(() => parseIntentSpecification({ ...s, objectives: [3] })).toThrow(/\$\.objectives\[0\]: expected string/);
    expect(() => parseIntentSpecification({ ...s, status: "done" })).toThrow(/must be one of/);
    expect(() => parseIntentSpecification({ ...s, schemaVersion: "2.0.0" })).toThrow(/schemaVersion/);
    expect(() => parseIntentSpecification({ ...s, primaryIntent: "x".repeat(20_001) })).toThrow(/longer than/);
    expect(() => parseIntentSpecification(JSON.parse(JSON.stringify(s).replace("{", '{"__proto__":{"x":1},')))).toThrow(/__proto__/);
    expect(() => parseIntentSpecification(null)).toThrow(/expected object, got null/);
  });
});
