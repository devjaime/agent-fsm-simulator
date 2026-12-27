import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CITRIPIO_STATES } from "../../domain/citripio/fsm";
import { QUALITY_DIMENSIONS } from "../../domain/citripio/quality";
import { PROVIDERS } from "../../domain/citripio/providers/registry";
import { PROVIDER_ERRORS } from "../../domain/citripio/providers/types";
import { COMPILE_MODES, LIST_FIELDS, TASK_TYPES } from "../../domain/citripio/types";
import { LAB_STRINGS } from "./strings";

const has = (key: string) => Object.hasOwn(LAB_STRINGS, key);
const dir = new URL("./", import.meta.url);
const sources = readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");

describe("lab strings", () => {
  it("defines every key written in the components", () => {
    const used = [...sources.matchAll(/"(lab\.[\w.-]+)"/g)].map((m) => m[1]).filter((k) => !k.endsWith("."));
    expect(used.length).toBeGreaterThan(100);
    expect([...new Set(used)].filter((k) => !has(k))).toEqual([]);
  });

  it("covers every value of the domain's lists", () => {
    const keys = [
      ...CITRIPIO_STATES.map((s) => `lab.state.${s}`), ...QUALITY_DIMENSIONS.map((d) => `lab.qd.${d}`), ...COMPILE_MODES.flatMap((m) => [`lab.mode.${m}`, `lab.modeHint.${m}`]),
      ...TASK_TYPES.map((x) => `lab.type.${x}`), ...LIST_FIELDS.map((f) => `lab.an.${f}`), ...PROVIDER_ERRORS.map((e) => `lab.err.${e}`),
      ...PROVIDERS.flatMap((p) => [`lab.co.note.${p.id}`, `lab.co.auth.${p.auth}`, `lab.co.sub.${p.subscription}`, `lab.co.cost.${p.cost}`, `lab.send.cost.${p.cost}`, `lab.co.browser.${p.browser}`]),
    ];
    expect(keys.filter((k) => !has(k))).toEqual([]);
  });

  it("uses the same parameters in both languages", () => {
    const params = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
    expect(Object.entries(LAB_STRINGS).filter(([, [en, es]]) => !es || params(en) !== params(es)).map(([k]) => k)).toEqual([]);
  });
});
