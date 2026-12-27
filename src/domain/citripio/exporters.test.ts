import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { compilePrompt } from "./compile";
import { EXAMPLES } from "./examples";
import { EXPORTERS, exporterFor, skillMarkdown, taskName } from "./exporters";
import { analyze, confirmAll } from "./fixtures";
import { buildPackage, importIntent, MANIFEST_SCHEMA, packageFiles, type PackageManifest } from "./package";
import { parseIntentSpecification, validate } from "./schema";
import { applyAnswers } from "./spec";
import { HARNESS_TARGETS } from "./types";
import { toYaml } from "./yaml";
import { crc32, createZip, readZip, ZipError } from "./zip";

const e = EXAMPLES[5];
const ready = confirmAll(applyAnswers(analyze(e.input), e.answers));
const createdAt = "2026-12-26T12:00:00.000Z";
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const manifestOf = async (zip: Uint8Array) => JSON.parse(text((await readZip(zip)).find((f) => f.path.endsWith("manifest.json"))!.data)) as PackageManifest;

describe("exporters", () => {
  it("covers every target and defaults to one-off task files", () => {
    expect(EXPORTERS.map((x) => x.id).sort()).toEqual([...HARNESS_TARGETS].sort());
    for (const x of EXPORTERS) {
      const { files } = x.export(ready);
      expect(x.supports(ready)).toBe(true);
      expect(files.length).toBeGreaterThan(0);
      if (x.id === "agent-skills") continue;
      for (const f of files) expect(f.recommended, f.path).toBe(f.kind !== "project" && f.kind !== "skill");
    }
  });

  it("uses the documented file of each harness and keeps the task out of it", () => {
    const project = (id: string) => exporterFor(id).export(ready).files.find((f) => f.kind === "project")!;
    expect(["claude-code", "codex", "gemini-cli", "opencode", "copilot", "cursor"].map((id) => project(id).path)).toEqual([
      "CLAUDE.md", "AGENTS.md", "GEMINI.md", "AGENTS.md", ".github/copilot-instructions.md", ".cursor/rules/project-context.mdc",
    ]);
    expect(project("claude-code").content).toContain("Sin cambiar su comportamiento actual.");
    expect(project("claude-code").content).not.toContain(ready.primaryIntent);
    expect(project("cursor").content).toMatch(/^---\ndescription: .+\nalwaysApply: true\n---\n/);
  });

  it("writes skills that follow the Agent Skills specification", () => {
    const long = { ...ready, primaryIntent: `Añade "caché": ${"x ".repeat(900)}` };
    for (const spec of [ready, long]) {
      const m = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(skillMarkdown(spec))!;
      expect(m[1]).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(m[1].length).toBeLessThanOrEqual(64);
      expect((JSON.parse(m[2]) as string).length).toBeLessThanOrEqual(1024);
      expect(exporterFor("agent-skills").export(spec).files[0].path).toBe(`${m[1]}/SKILL.md`);
    }
  });

  it("exports JSON that reads back identical", () => {
    const f = exporterFor("generic-json").export(ready).files[0];
    expect(parseIntentSpecification(JSON.parse(f.content))).toEqual(ready);
  });

  it("quotes any YAML scalar that could change meaning", () => {
    const yaml = toYaml({ a: "no", b: "x: y", c: "- z", d: "line\nbreak", e: [], f: [{ g: 1, h: [true, null] }, "ok text"], i: {}, j: "#c", k: "1.0", l: "" });
    expect(yaml).toBe('a: "no"\nb: "x: y"\nc: "- z"\nd: "line\\nbreak"\ne: []\nf:\n  - g: 1\n    h:\n      - true\n      - null\n  - ok text\ni: {}\nj: "#c"\nk: "1.0"\nl: ""\n');
  });

  it("marks unvalidated prompts as incomplete in every mode", () => {
    const draft = analyze(e.input);
    for (const mode of ["preserve", "optimize"] as const) {
      expect(exporterFor("codex").export(draft, compilePrompt(draft, mode)).files[0].content).toMatch(/^> Borrador incompleto/);
    }
    expect(exporterFor("codex").export(ready).files[0].content).not.toContain("Borrador incompleto");
  });
});

describe("Citripio Intent Package v1", () => {
  it("round-trips without losing information, manual edits included", async () => {
    for (const x of EXAMPLES) {
      for (const spec of [analyze(x.input), confirmAll(applyAnswers(analyze(x.input), x.answers))]) {
        const prompt = { ...compilePrompt(spec, "optimize"), markdown: "Edited by hand ✏️\n", engine: "user" };
        const input = { spec, prompt, harnesses: ["claude-code", "codex"] as const, createdAt };
        const zip = buildPackage(input);
        const back = await importIntent(zip);
        expect(back).toEqual({ spec, prompt });
        expect(buildPackage({ ...input, ...back, prompt: back.prompt! })).toEqual(zip);
      }
    }
  });

  it("describes itself in the manifest and holds only what was selected", async () => {
    const prompt = compilePrompt(ready, "specification");
    const zip = buildPackage({ spec: ready, prompt, harnesses: ["gemini-cli"], createdAt }, new Set(["harness/gemini/TASK.md"]));
    const manifest = await manifestOf(zip);
    expect(validate(MANIFEST_SCHEMA, manifest)).toEqual([]);
    expect(manifest).toMatchObject({ experimental: true, createdAt, language: "es", validation: { status: "validated" }, pendingAssumptions: [] });
    const paths = (await readZip(zip)).map((f) => f.path.replace("citripio-task/", ""));
    expect(paths).toEqual(["manifest.json", "intent.json", "PROMPT.md", "harness/gemini/TASK.md"]);
    expect(manifest.files.map((f) => f.path)).toEqual(paths);
  });

  it("reports drafts and pending assumptions", async () => {
    const spec = analyze(e.input);
    const manifest = await manifestOf(buildPackage({ spec, prompt: compilePrompt(spec, "preserve"), harnesses: [], createdAt }));
    expect(manifest.validation.status).toBe("draft");
    expect(manifest.pendingAssumptions.length).toBeGreaterThan(0);
  });

  it("never writes a secret into any file", () => {
    const key = `sk-${"proj"}-${"b2".repeat(12)}`;
    const spec = analyze(`Fix the login. The key is ${key}.`, { additionalContext: `OPENAI=${key}` });
    const files = packageFiles({ spec, prompt: compilePrompt(spec, "specification"), harnesses: [...HARNESS_TARGETS] });
    expect(files.map((f) => f.content).join()).not.toContain(key);
    expect(files.find((f) => f.path === "PROMPT.md")!.content).toContain("[REDACTED:");
    for (const f of files.filter((x) => x.path.endsWith(".json"))) expect(() => JSON.parse(f.content)).not.toThrow();
  });

  it("imports a lone intent.json", async () => {
    expect(await importIntent(new TextEncoder().encode(JSON.stringify(ready)))).toEqual({ spec: ready, prompt: null });
  });

  it("rejects hostile or broken files", async () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    await expect(importIntent(enc("not json"))).rejects.toThrow(/not valid JSON/);
    await expect(importIntent(enc('{"constructor":1}'))).rejects.toThrow(/Invalid IntentSpecification/);
    await expect(importIntent(createZip([{ path: "x.txt", data: enc("x") }]))).rejects.toThrow(/manifest\.json is missing/);
    await expect(importIntent(createZip([{ path: "manifest.json", data: enc('{"format":"other"}') }]))).rejects.toThrow(/Invalid manifest/);
    expect(taskName({ ...ready, primaryIntent: "../../etc/passwd" })).toBe("etc-passwd");
  });
});

describe("zip", () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  /** A stored zip turned into a deflated one with the sizes we choose. */
  function deflated(path: string, content: Uint8Array, declared = content.length) {
    const packed = new Uint8Array(deflateRawSync(content));
    const zip = createZip([{ path, data: packed }]);
    const v = new DataView(zip.buffer);
    const central = 30 + path.length + packed.length;
    v.setUint16(8, 8, true);
    v.setUint16(central + 10, 8, true);
    v.setUint32(central + 16, crc32(content), true);
    v.setUint32(central + 24, declared, true);
    return zip;
  }

  it("reads deflated entries, as other tools write them", async () => {
    const [f] = await readZip(deflated("a/b.txt", enc("hola ".repeat(500))));
    expect(text(f.data)).toBe("hola ".repeat(500));
  });

  it("refuses unsafe paths, bombs, corruption and truncation", async () => {
    for (const path of ["../x", "/etc/x", "a/../../x", "C:/x", "a\\..\\x"]) expect(() => createZip([{ path, data: enc("x") }])).toThrow(ZipError);
    const evil = createZip([{ path: "aa/x", data: enc("x") }]);
    for (let i = 0; i < evil.length - 1; i++) if (evil[i] === 97 && evil[i + 1] === 97) evil.set([46, 46], i);
    await expect(readZip(evil)).rejects.toThrow(/Unsafe path/);
    await expect(readZip(deflated("b", new Uint8Array(1_000_000), 10))).rejects.toThrow(/larger than it declares/);
    await expect(readZip(deflated("b", new Uint8Array(100), 50_000_000))).rejects.toThrow(/too large/);
    const bad = createZip([{ path: "a", data: enc("hello") }]);
    bad[32] ^= 1;
    await expect(readZip(bad)).rejects.toThrow(/Checksum/);
    await expect(readZip(bad.slice(0, 40))).rejects.toThrow(ZipError);
    await expect(readZip(bad.slice(20))).rejects.toThrow(ZipError);
  });
});
