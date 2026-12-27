import { validateCompiled } from "./compile";
import {
  draftBanner, EXPORTERS, exporterFor, redactForExport, schemaJson, taskName, type ExportFile,
} from "./exporters";
import { parseIntentSpecification, SchemaError, validate, type JsonSchema } from "./schema";
import { pendingAssumptions } from "./spec";
import { wordingFor } from "./text";
import { COMPILE_MODES, HARNESS_TARGETS, SCHEMA_VERSION, type CompiledPrompt, type HarnessTarget, type IntentSpecification } from "./types";
import { createZip, readZip } from "./zip";

/** Citripio Intent Package v1: an experimental format of this project, not an industry standard. */
export const PACKAGE_FORMAT = "citripio-intent-package";
export const PACKAGE_VERSION = 1;
export const PACKAGE_ROOT = "citripio-task";

export interface PackageManifest {
  format: typeof PACKAGE_FORMAT;
  version: typeof PACKAGE_VERSION;
  experimental: true;
  name: string;
  schemaVersion: string;
  createdAt: string;
  language: string;
  taskType: string;
  compatibleHarnesses: string[];
  files: { path: string; kind: string }[];
  validation: { status: "validated" | "draft"; issues: { code: string; severity: string; detail: string }[] };
  pendingAssumptions: string[];
  /** What is needed to restore PROMPT.md exactly, manual edits included. */
  prompt: { mode: string; engine: string; draft: boolean };
  usage: string;
}

const str: JsonSchema = { type: "string", maxLength: 20_000 };
const obj = (properties: Record<string, JsonSchema>): JsonSchema => ({ type: "object", required: Object.keys(properties), properties });
const arr = (items: JsonSchema): JsonSchema => ({ type: "array", maxItems: 500, items });

export const MANIFEST_SCHEMA: JsonSchema = obj({
  format: { type: "string", const: PACKAGE_FORMAT },
  version: { type: "integer", const: PACKAGE_VERSION },
  experimental: { type: "boolean" },
  name: str, schemaVersion: { type: "string", const: SCHEMA_VERSION }, createdAt: str, language: str, taskType: str,
  compatibleHarnesses: arr(str),
  files: arr(obj({ path: str, kind: str })),
  validation: obj({ status: { type: "string", enum: ["validated", "draft"] }, issues: arr(obj({ code: str, severity: str, detail: str })) }),
  pendingAssumptions: arr(str),
  prompt: obj({ mode: { type: "string", enum: COMPILE_MODES }, engine: str, draft: { type: "boolean" } }),
  usage: str,
});

/** Folder of each harness inside the package. */
const FOLDERS: Partial<Record<HarnessTarget, string>> = {
  "claude-code": "claude-code", codex: "codex", "gemini-cli": "gemini", opencode: "opencode", copilot: "copilot", cursor: "cursor",
};
export const PACKAGE_HARNESSES = HARNESS_TARGETS.filter((h) => FOLDERS[h]);

/** Without these the package cannot be imported again. */
export const REQUIRED_FILES: readonly string[] = ["manifest.json", "intent.json", "PROMPT.md"];

const USAGE = {
  es: "Para una sola tarea, pega PROMPT.md en tu herramienta o usa TASK.md de la carpeta harness/. Los archivos de skills y de proyecto son opcionales: cópialos a mano y no reemplaces los que ya tengas. Para seguir editando, importa este ZIP en Citripio Lab.",
  en: "For a one-off task, paste PROMPT.md into your tool or use TASK.md from the harness/ folder. Skill and project files are optional: copy them by hand and do not replace the ones you have. To keep editing, import this ZIP into Citripio Lab.",
} as const;

export interface PackageInput {
  spec: IntentSpecification;
  prompt: CompiledPrompt;
  harnesses: readonly HarnessTarget[];
  createdAt: string;
}

/** Every file the package can hold, already redacted. The caller picks which ones to write. */
export function packageFiles({ spec: rawSpec, prompt: rawPrompt, harnesses }: Omit<PackageInput, "createdAt">): ExportFile[] {
  const { spec, prompt } = redactForExport(rawSpec, rawPrompt);
  const lang = wordingFor(spec.language);
  const readme = lang === "es"
    ? `# ${taskName(spec)}\n\nCitripio Intent Package v1, un formato experimental de Citripio Lab. No es un estándar de la industria.\n\n${USAGE.es}\n`
    : `# ${taskName(spec)}\n\nCitripio Intent Package v1, an experimental format of Citripio Lab. It is not an industry standard.\n\n${USAGE.en}\n`;
  const from = (id: HarnessTarget, prefix: string, recommended?: boolean) =>
    exporterFor(id).export(spec, prompt).files.map((f) => ({ ...f, path: `${prefix}${f.path}`, recommended: recommended ?? f.recommended }));
  return [
    ...from("generic-json", "").filter((f) => f.path === "intent.json"),
    schemaJson(),
    ...from("generic-markdown", ""),
    ...from("generic-yaml", "", false),
    { path: "README.md", content: readme, kind: "guide", recommended: true },
    ...harnesses.filter((h) => FOLDERS[h]).flatMap((h) => from(h, `harness/${FOLDERS[h]}/`)),
    ...from("agent-skills", "skills/", harnesses.includes("agent-skills")),
  ];
}

export function buildManifest({ spec: rawSpec, prompt: rawPrompt, createdAt }: PackageInput, files: readonly ExportFile[]): PackageManifest {
  const { spec, prompt } = redactForExport(rawSpec, rawPrompt);
  const { valid, issues } = validateCompiled(spec, prompt);
  return {
    format: PACKAGE_FORMAT, version: PACKAGE_VERSION, experimental: true,
    name: taskName(spec), schemaVersion: spec.schemaVersion, createdAt, language: spec.language, taskType: spec.taskType,
    compatibleHarnesses: EXPORTERS.filter((e) => e.supports(spec)).map((e) => e.id),
    files: [{ path: "manifest.json", kind: "manifest" }, ...files.map(({ path, kind }) => ({ path, kind }))],
    validation: { status: valid ? "validated" : "draft", issues },
    pendingAssumptions: pendingAssumptions(spec),
    prompt: { mode: prompt.mode, engine: prompt.engine, draft: prompt.draft },
    usage: USAGE[wordingFor(spec.language)],
  };
}

/** Writes the selected files (plus the required ones) under a single root folder. */
export function buildPackage(input: PackageInput, selected?: ReadonlySet<string>): Uint8Array<ArrayBuffer> {
  const files = packageFiles(input).filter((f) => REQUIRED_FILES.includes(f.path) || (selected ? selected.has(f.path) : f.recommended));
  const manifest = buildManifest(input, files);
  const enc = new TextEncoder();
  return createZip(
    [{ path: "manifest.json", content: `${JSON.stringify(manifest, null, 2)}\n` }, ...files].map((f) => ({ path: `${PACKAGE_ROOT}/${f.path}`, data: enc.encode(f.content) })),
    new Date(input.createdAt),
  );
}

export interface ImportedIntent {
  spec: IntentSpecification;
  /** Null when only intent.json was available. */
  prompt: CompiledPrompt | null;
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new SchemaError(what, ["is not valid JSON"]);
  }
}

/** Reads a package or a lone intent.json. Everything inside is data: it is validated, never followed. */
export async function importIntent(bytes: Uint8Array): Promise<ImportedIntent> {
  const text = (b: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(b);
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) return { spec: parseIntentSpecification(parseJson(text(bytes), "intent.json")), prompt: null };
  const entries = await readZip(bytes);
  // The root folder may have been renamed, or removed by re-zipping its content.
  const at = entries.find((e) => /^(?:[^/]+\/)?manifest\.json$/.test(e.path));
  if (!at) throw new SchemaError("Invalid package", ["manifest.json is missing"]);
  const root = at.path.slice(0, -"manifest.json".length);
  const read = (name: string) => {
    const e = entries.find((x) => x.path === root + name);
    if (!e) throw new SchemaError("Invalid package", [`${name} is missing`]);
    return text(e.data);
  };
  const manifest = parseJson(read("manifest.json"), "manifest.json");
  const errors = validate(MANIFEST_SCHEMA, manifest);
  if (errors.length) throw new SchemaError("Invalid manifest", errors);
  const { prompt } = manifest as PackageManifest;
  const spec = parseIntentSpecification(parseJson(read("intent.json"), "intent.json"));
  const banner = draftBanner(spec);
  const file = read("PROMPT.md");
  const markdown = file.startsWith(banner) ? file.slice(banner.length) : file;
  return { spec, prompt: { mode: prompt.mode as CompiledPrompt["mode"], engine: prompt.engine, draft: prompt.draft, markdown } };
}

