import { compilePrompt, validateCompiled } from "./compile";
import { mapStrings, redactSecrets } from "./privacy";
import { INTENT_JSON_SCHEMA } from "./schema";
import { slug, wordingFor } from "./text";
import { HARNESS_TARGETS, type CompiledPrompt, type HarnessTarget, type IntentSpecification } from "./types";
import { toYaml } from "./yaml";

/**
 * What a file is for. "task" is a one-off instruction; "project" stays in a repository and
 * affects every later session; "skill" is reusable on demand. Harness configuration (settings,
 * permissions, hooks) is never generated: nothing in an intent authorizes changing it.
 */
export type FileKind = "task" | "spec" | "data" | "skill" | "project" | "guide" | "manifest";

export interface ExportFile {
  path: string;
  content: string;
  kind: FileKind;
  /** Whether it starts selected. Skills and project instructions are always opt-in. */
  recommended: boolean;
}

export interface ExportBundle {
  target: HarnessTarget;
  files: ExportFile[];
}

export interface HarnessExporter {
  id: HarnessTarget;
  name: string;
  supports(spec: IntentSpecification): boolean;
  /** Without a prompt it compiles the specification itself. */
  export(spec: IntentSpecification, prompt?: CompiledPrompt): ExportBundle;
}

const W = {
  es: {
    draft: "Borrador incompleto de Citripio: quedan puntos sin confirmar.",
    criteria: "Criterios de aceptación", none: "El usuario no confirmó criterios de aceptación.", suggested: "Sugeridos por Citripio, sin confirmar",
    project: "Instrucciones del proyecto", merge: "Propuesta de Citripio. Revísala e intégrala a mano: no reemplaces un archivo existente.",
    context: "Contexto", constraints: "Restricciones", stack: "Tecnologías",
    when: "Úsala cuando el usuario pida este mismo tipo de tarea.", adapt: "Este contenido salió de una tarea concreta. Antes de aplicarlo, comprueba qué contexto sigue siendo válido.",
    how: "Cómo usar TASK.md", open: (n: string) => `1. Abre ${n} en la carpeta de tu proyecto.\n2. Pega el contenido de TASK.md, o copia el archivo al proyecto y pide que lo lea.`,
    skill: (p: string) => `La skill es para reutilizar: cópiala como \`${p}\`.`,
    persistent: (p: string) => `\`${p}\` afecta a todas las sesiones futuras del proyecto. Si ya existe, integra solo lo que te sirva.`,
    optional: "Archivos opcionales", noConfig: "Citripio no genera configuración ni permisos de la herramienta.",
  },
  en: {
    draft: "Incomplete draft by Citripio: some points are still unconfirmed.",
    criteria: "Acceptance criteria", none: "The user has not confirmed any acceptance criteria.", suggested: "Suggested by Citripio, unconfirmed",
    project: "Project instructions", merge: "Proposed by Citripio. Review it and merge it by hand: do not replace an existing file.",
    context: "Context", constraints: "Constraints", stack: "Technologies",
    when: "Use it when the user asks for this kind of task.", adapt: "This content came from one specific task. Before applying it, check which parts still apply.",
    how: "How to use TASK.md", open: (n: string) => `1. Open ${n} in your project folder.\n2. Paste the content of TASK.md, or copy the file into the project and ask it to read it.`,
    skill: (p: string) => `The skill is for reuse: copy it as \`${p}\`.`,
    persistent: (p: string) => `\`${p}\` affects every later session in the project. If it already exists, merge only the parts you need.`,
    optional: "Optional files", noConfig: "Citripio does not generate tool configuration or permissions.",
  },
} as const;

export const wording = (spec: IntentSpecification) => W[wordingFor(spec.language)];
const bullets = (xs: readonly string[]) => xs.map((x) => `- ${x.replace(/\n+/g, "\n  ")}`).join("\n");
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

export const taskName = (spec: IntentSpecification) => slug(spec.primaryIntent || spec.originalInput);

/** Removes anything that looks like a credential. Every exported byte goes through here. */
export function redactForExport(spec: IntentSpecification, prompt: CompiledPrompt): { spec: IntentSpecification; prompt: CompiledPrompt } {
  return { spec: mapStrings(spec, redactSecrets), prompt: { ...prompt, markdown: redactSecrets(prompt.markdown) } };
}

export const draftBanner = (spec: IntentSpecification) => `> ${wording(spec).draft}\n\n`;

/** The prompt as a file: an unvalidated one always says so on its first line. */
export function promptFile(spec: IntentSpecification, prompt: CompiledPrompt): string {
  return validateCompiled(spec, prompt).valid ? prompt.markdown : draftBanner(spec) + prompt.markdown;
}

export function criteriaMarkdown(spec: IntentSpecification): string {
  const w = wording(spec);
  const suggested = spec.suggestions.filter((s) => s.field === "acceptanceCriteria" && s.status === "pending").map((s) => s.content);
  const body = spec.acceptanceCriteria.length ? spec.acceptanceCriteria.map((c) => `- [ ] ${c}`).join("\n") : w.none;
  return `# ${w.criteria}\n\n${body}\n${suggested.length ? `\n## ${w.suggested}\n\n${bullets(suggested)}\n` : ""}`;
}

/** SKILL.md following the Agent Skills specification (agentskills.io/specification). */
export function skillMarkdown(spec: IntentSpecification): string {
  const w = wording(spec);
  const intent = (spec.primaryIntent || spec.originalInput).replace(/\s+/g, " ").trim();
  const room = 1024 - w.when.length - 1;
  const description = `${intent.length > room ? `${intent.slice(0, room - 1)}…` : intent} ${w.when}`;
  const body = compilePrompt(spec, "clarify").markdown;
  return `---\nname: ${taskName(spec)}\ndescription: ${JSON.stringify(description)}\n---\n\n${w.adapt}\n\n${validateCompiled(spec, compilePrompt(spec, "clarify")).valid ? "" : draftBanner(spec)}${body}`;
}

/** Only what can outlive the task: the task itself never becomes a permanent rule. */
function projectMarkdown(spec: IntentSpecification): string {
  const w = wording(spec);
  const context = spec.context.filter((c) => c.confirmed && c.source === "user").map((c) => c.content);
  const section = (title: string, xs: readonly string[]) => (xs.length ? `\n## ${title}\n\n${bullets(xs)}\n` : "");
  return `# ${w.project}\n\n<!-- ${w.merge} -->\n${section(w.context, context)}${section(w.stack, spec.dependencies)}${section(w.constraints, spec.constraints)}`;
}

const hasProjectRules = (spec: IntentSpecification) =>
  spec.constraints.length + spec.dependencies.length + spec.context.filter((c) => c.confirmed && c.source === "user").length > 0;

interface Profile {
  id: HarnessTarget;
  name: string;
  /** Project instruction file, from the official documentation (see docs/citripio/providers.md). */
  project: string;
  skills: string;
  wrap?: (markdown: string) => string;
}

const PROFILES: readonly Profile[] = [
  { id: "claude-code", name: "Claude Code", project: "CLAUDE.md", skills: ".claude/skills" },
  { id: "codex", name: "OpenAI Codex", project: "AGENTS.md", skills: ".agents/skills" },
  { id: "gemini-cli", name: "Gemini CLI", project: "GEMINI.md", skills: ".gemini/skills" },
  { id: "opencode", name: "OpenCode", project: "AGENTS.md", skills: ".opencode/skills" },
  { id: "copilot", name: "GitHub Copilot", project: ".github/copilot-instructions.md", skills: ".github/skills" },
  {
    id: "cursor", name: "Cursor", project: ".cursor/rules/project-context.mdc", skills: ".cursor/skills",
    wrap: (md) => `---\ndescription: Project context and constraints\nalwaysApply: true\n---\n\n${md}`,
  },
];

function harnessExporter(p: Profile): HarnessExporter {
  return {
    id: p.id, name: p.name,
    supports: (spec) => spec.originalInput.trim() !== "",
    export(spec, prompt = compilePrompt(spec, "specification")) {
      const w = wording(spec);
      const skill = `${p.skills}/${taskName(spec)}/SKILL.md`;
      const project = hasProjectRules(spec);
      const guide = `# ${p.name}\n\n## ${w.how}\n\n${w.open(p.name)}\n\n## ${w.optional}\n\n${bullets([w.skill(skill), ...(project ? [w.persistent(p.project)] : [])])}\n\n${w.noConfig}\n`;
      const rules = projectMarkdown(spec);
      return {
        target: p.id,
        files: [
          { path: "TASK.md", content: promptFile(spec, prompt), kind: "task", recommended: true },
          { path: "README.md", content: guide, kind: "guide", recommended: true },
          { path: skill, content: skillMarkdown(spec), kind: "skill", recommended: false },
          ...(project ? [{ path: p.project, content: p.wrap ? p.wrap(rules) : rules, kind: "project" as const, recommended: false }] : []),
        ],
      };
    },
  };
}

type Render = (spec: IntentSpecification, prompt: CompiledPrompt) => ExportFile[];
const generic = (id: HarnessTarget, name: string, render: Render): HarnessExporter => ({
  id, name,
  supports: (spec) => spec.originalInput.trim() !== "",
  export: (spec, prompt = compilePrompt(spec, "specification")) => ({ target: id, files: render(spec, prompt) }),
});

export const intentJson = (spec: IntentSpecification): ExportFile => ({ path: "intent.json", content: json(spec), kind: "data", recommended: true });
export const schemaJson = (): ExportFile => ({ path: "intent.schema.json", content: json(INTENT_JSON_SCHEMA), kind: "data", recommended: true });

export const EXPORTERS: readonly HarnessExporter[] = [
  ...PROFILES.map(harnessExporter),
  generic("generic-markdown", "Generic Markdown", (spec, prompt) => [
    { path: "PROMPT.md", content: promptFile(spec, prompt), kind: "task", recommended: true },
    { path: "SPEC.md", content: compilePrompt(spec, "specification").markdown, kind: "spec", recommended: true },
    { path: "acceptance-criteria.md", content: criteriaMarkdown(spec), kind: "spec", recommended: true },
  ]),
  generic("generic-json", "Generic JSON", (spec) => [intentJson(spec), schemaJson()]),
  generic("generic-yaml", "Generic YAML", (spec) => [{ path: "intent.yaml", content: toYaml(spec), kind: "data", recommended: true }]),
  generic("agent-skills", "Agent Skills", (spec) => [{ path: `${taskName(spec)}/SKILL.md`, content: skillMarkdown(spec), kind: "skill", recommended: true }]),
];

export function exporterFor(id: string): HarnessExporter {
  return EXPORTERS.find((e) => e.id === id) ?? EXPORTERS.find((e) => e.id === "generic-markdown")!;
}

export const isHarnessTarget = (id: string): id is HarnessTarget => (HARNESS_TARGETS as readonly string[]).includes(id);
