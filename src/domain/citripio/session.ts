import { compilePrompt, validateCompiled } from "./compile";
import {
  can, createMachine, DEFAULT_LIMITS, dispatch, LimitReachedError, statusOf, WORKING_STATES,
  type CitripioEvent, type CitripioLimits, type CitripioMachine,
} from "./fsm";
import { importIntent } from "./package";
import { Anonymizer, mapStrings, redactSecrets } from "./privacy";
import { analysisCall, compileCall, manualRequest, specificationFrom, type ModelCall } from "./providers/draft";
import type { FetchLike } from "./providers/http";
import { createProvider, defaultProviderSettings, providerInfo } from "./providers/registry";
import { ProviderError, type ProviderSettings } from "./providers/types";
import { SchemaError } from "./schema";
import {
  applyAnswers, approve, baseSpecification, blockers, openQuestions, sync, type AnalysisRequest, type Answer,
} from "./spec";
import type { CompiledPrompt, CompileMode, IntentSpecification, UserVerdict, ValidationResult } from "./types";
import { ZipError } from "./zip";

export interface SendOptions {
  redact: boolean;
  anonymize: boolean;
}

export interface SessionError {
  code: string;
  detail: string;
}

export interface SessionState {
  draft: Omit<AnalysisRequest, "id">;
  providerId: string;
  mode: CompileMode;
  machine: CitripioMachine;
  spec: IntentSpecification | null;
  /** The specification as first analyzed: what the original text leaves open. */
  initial: IntentSpecification | null;
  /** Null while the specification changed since the last compilation: the UI shows a live preview. */
  compiled: CompiledPrompt | null;
  validation: ValidationResult | null;
  versions: readonly CompiledPrompt[];
  error: SessionError | null;
}

const emptyDraft = (): SessionState["draft"] => ({ input: "", additionalContext: "", imports: [], language: "auto", taskType: "auto", targetHarness: "claude-code" });

/** Exactly what would leave the page. The preview and the call use this same function. */
export function prepare<T>(value: T, o: SendOptions): { value: T; anonymizer: Anonymizer } {
  const anonymizer = new Anonymizer();
  const change = (s: string) => {
    const safe = o.redact ? redactSecrets(s) : s;
    return o.anonymize ? anonymizer.apply(safe) : safe;
  };
  return { value: mapStrings(value, change), anonymizer };
}

/** A request about to leave the page. Headers are left out: they carry the key. */
export interface Outgoing {
  url: string;
  body: unknown;
  /** Personal values replaced by placeholders. */
  anonymized: number;
}

/** Events that move the machine without changing what the specification is worth. */
const NEUTRAL = new Set<CitripioEvent>(["simulate", "simulated", "simulated_draft", "export_draft", "cancel"]);

/**
 * Drives one intent from text to package. Framework-free: the UI subscribes to it, and every
 * step goes through the state machine, so an undeclared step cannot happen.
 */
export class CitripioSession {
  private state: SessionState;
  private readonly listeners = new Set<() => void>();
  /** API keys and tokens. Kept out of `state` so nothing that renders or exports can pick them up. */
  private readonly settings = new Map<string, ProviderSettings>();
  private running: AbortController | null = null;

  constructor(private readonly deps: { now?: () => number; newId?: () => string; fetchFn?: FetchLike; limits?: CitripioLimits } = {}) {
    this.state = {
      draft: emptyDraft(), providerId: "offline", mode: "specification", machine: createMachine(this.now(), deps.limits ?? DEFAULT_LIMITS),
      spec: null, initial: null, compiled: null, validation: null, versions: [], error: null,
    };
  }

  // ---------------------------------------------------------------- store

  getState = (): SessionState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private set(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Moves the machine and keeps the specification's status in step with it. */
  private go(event: CitripioEvent, patch: Partial<SessionState> = {}): void {
    const machine = dispatch(this.state.machine, event, this.now());
    const spec = patch.spec === undefined ? this.state.spec : patch.spec;
    this.set({ ...patch, machine, spec: spec && !NEUTRAL.has(event) ? { ...spec, status: statusOf(machine.state) } : spec });
  }

  can = (event: CitripioEvent): boolean => can(this.state.machine, event);

  get working(): boolean {
    return WORKING_STATES.includes(this.state.machine.state);
  }

  // ---------------------------------------------------------------- input

  setDraft(patch: Partial<SessionState["draft"]>): void {
    this.set({ draft: { ...this.state.draft, ...patch } });
    // The target only changes what is exported, so it does not require a new analysis.
    if (patch.targetHarness && this.state.spec) this.set({ spec: { ...this.state.spec, targetHarness: patch.targetHarness } });
  }

  setProvider(providerId: string): void {
    this.set({ providerId: providerInfo(providerId).id, error: null });
  }

  providerSettings(id: string): ProviderSettings {
    return this.settings.get(id) ?? defaultProviderSettings(id);
  }

  setProviderSettings(id: string, patch: Partial<ProviderSettings>): void {
    this.settings.set(id, { ...this.providerSettings(id), ...patch });
    this.set({});
  }

  forgetKeys(): void {
    this.settings.clear();
    this.set({});
  }

  provider(id = this.state.providerId) {
    return createProvider(id, this.providerSettings(id), this.deps.fetchFn);
  }

  setLimits(limits: Partial<CitripioLimits>): void {
    this.set({ machine: { ...this.state.machine, limits: { ...this.state.machine.limits, ...limits } } });
  }

  request(): AnalysisRequest {
    const id = this.deps.newId?.() ?? `cit-${crypto.randomUUID().slice(0, 8)}`;
    return { id, ...this.state.draft };
  }

  // ---------------------------------------------------------------- analysis

  async analyze(options: SendOptions = { redact: true, anonymize: false }): Promise<void> {
    if (!this.state.draft.input.trim() || !(this.can("submit") || this.can("retry"))) return;
    const retry = this.state.machine.state === "ERROR" && this.can("retry") && this.state.error?.code !== "file";
    const req = this.request();
    this.go(retry ? "retry" : "submit", { spec: null, initial: null, compiled: null, validation: null, versions: [], error: null });
    this.go("analyze");
    const run = (this.running = new AbortController());
    try {
      const spec = await this.runAnalysis(req, options, run.signal);
      if (this.running === run) this.finishAnalysis(spec);
    } catch (e) {
      if (this.running === run) this.go("fail", { error: describe(e) });
    } finally {
      if (this.running === run) this.running = null;
    }
  }

  private async runAnalysis(req: AnalysisRequest, options: SendOptions, signal: AbortSignal): Promise<IntentSpecification> {
    if (!providerInfo(this.state.providerId).adapter) return this.provider().analyzeIntent(req);
    const { value: request, anonymizer } = prepare(req, options);
    const spec = mapStrings(await this.provider().analyzeIntent(request, { signal }), anonymizer.restore);
    return withRawMaterial(spec, req);
  }

  /** What a call would send and where. Null when the provider sends nothing; throws on a bad address. */
  outgoing(kind: "analyze" | "compile", options: SendOptions): Outgoing | null {
    const { adapter } = providerInfo(this.state.providerId);
    const { spec, mode } = this.state;
    if (!adapter || (kind === "compile" && !spec)) return null;
    const build = <T,>(source: T, call: (v: T) => ModelCall): Outgoing => {
      const { value, anonymizer } = prepare(source, options);
      const settings = this.providerSettings(adapter.id);
      const { url, body } = adapter.request({ ...settings, model: settings.model.trim() }, call(value));
      return { url, body, anonymized: anonymizer.size };
    };
    return kind === "analyze" ? build(this.request(), analysisCall) : build(spec!, (v) => compileCall(v, mode));
  }

  /** Manual Harness Mode: the text to paste in the user's own client. */
  manualText(options: SendOptions): string {
    return manualRequest(prepare(this.request(), options).value);
  }

  private finishAnalysis(spec: IntentSpecification): void {
    this.go("extracted", { spec, initial: spec });
    this.go("context_ready");
    this.go(openQuestions(spec).length ? "questions_found" : "no_questions");
  }

  /** Manual Harness Mode: the answer the user brings back from their own client. */
  importAnswer(text: string, options: SendOptions = { redact: true, anonymize: false }): boolean {
    if (!this.state.draft.input.trim() || !this.can("submit")) return false;
    const req = this.request();
    let spec: IntentSpecification;
    try {
      spec = specificationFrom(prepare(req, options).anonymizer.restore(text), req);
    } catch (e) {
      this.set({ error: describe(e) });
      return false;
    }
    this.go("submit", { spec: null, initial: null, compiled: null, validation: null, versions: [], error: null });
    this.go("analyze");
    this.finishAnalysis(spec);
    return true;
  }

  cancel(): void {
    if (!this.can("cancel")) return;
    this.running?.abort();
    this.running = null;
    this.go("cancel", { error: null });
  }

  reset(): void {
    this.running?.abort();
    this.running = null;
    const { providerId, mode, machine } = this.state;
    this.set({
      draft: emptyDraft(), providerId, mode, machine: createMachine(this.now(), machine.limits),
      spec: null, initial: null, compiled: null, validation: null, versions: [], error: null,
    });
  }

  // ---------------------------------------------------------------- clarification and review

  answer(answers: Readonly<Record<string, Answer>>): void {
    if (!this.state.spec || !this.attempt("answer")) return;
    const spec = applyAnswers(this.state.spec, answers);
    this.go("context_ready", { spec, ...STALE });
    this.go(openQuestions(spec).some((q) => q.item.blocking) ? "questions_found" : "no_questions");
  }

  skipQuestions(): void {
    if (this.can("skip_questions")) this.go("skip_questions");
  }

  askMore(): void {
    if (this.can("review")) this.go("review", STALE);
    if (this.can("ask_more")) this.go("ask_more");
  }

  /** Any correction made by the user. It sends an approved specification back to review. */
  edit(change: (spec: IntentSpecification) => IntentSpecification): void {
    if (!this.state.spec) return;
    if (this.can("review")) this.go("review");
    if (this.can("edit")) this.go("edit", { spec: sync(change(this.state.spec)), ...STALE });
  }

  setVerdict(userVerdict: UserVerdict | null): void {
    if (this.state.spec) this.set({ spec: { ...this.state.spec, userVerdict } });
  }

  // ---------------------------------------------------------------- prompt

  /** The compiled prompt, or a live draft of the current specification. */
  prompt(): CompiledPrompt | null {
    const { compiled, spec, mode } = this.state;
    return compiled ?? (spec ? compilePrompt(spec, mode) : null);
  }

  setMode(mode: CompileMode): void {
    if (mode === this.state.mode) return;
    if (this.state.compiled && this.state.spec) {
      if (!this.attempt("regenerate")) return;
      this.set({ mode });
      this.settle(compilePrompt(this.state.spec, mode));
    } else this.set({ mode });
  }

  /** "I read the interpretation and agree": compiles and validates. */
  approve(): void {
    if (!this.state.spec || !this.can("approve")) return;
    const spec = approve(this.state.spec);
    this.go("approve", { spec, error: null });
    this.settle(compilePrompt(spec, this.state.mode));
  }

  /** Compiles again. With a provider, a failure falls back to the built-in compiler and says so. */
  async regenerate(options?: SendOptions): Promise<void> {
    const { spec, mode, providerId } = this.state;
    if (!spec || !this.attempt("regenerate")) return;
    if (!options || !providerInfo(providerId).adapter) return this.settle(compilePrompt(spec, mode));
    const run = (this.running = new AbortController());
    const { value, anonymizer } = prepare(spec, options);
    let prompt: CompiledPrompt;
    let error: SessionError | null = null;
    try {
      prompt = await this.provider().compilePrompt(value, { mode, signal: run.signal });
      prompt = { ...prompt, markdown: anonymizer.restore(prompt.markdown) };
    } catch (e) {
      error = describe(e);
      prompt = compilePrompt(spec, mode);
    }
    if (this.running !== run) return;
    this.running = null;
    this.settle(prompt);
    this.set({ error });
  }

  private settle(prompt: CompiledPrompt): void {
    const validation = validateCompiled(this.state.spec!, prompt);
    const known = this.state.versions.some((v) => v.markdown === prompt.markdown && v.engine === prompt.engine);
    if (this.state.machine.state === "PROMPT_COMPILATION") this.go("compiled");
    this.go(validation.valid ? "valid" : "blocked", { compiled: prompt, validation, versions: known ? this.state.versions : [...this.state.versions, prompt].slice(-20) });
  }

  editPrompt(markdown: string): void {
    const current = this.prompt();
    if (!current || markdown === current.markdown || !this.can("prompt_edited")) return;
    this.replacePrompt({ ...current, markdown, engine: "user" });
  }

  restore(index: number): void {
    const version = this.state.versions[index];
    if (version && this.can("prompt_edited")) this.replacePrompt(version);
  }

  private replacePrompt(prompt: CompiledPrompt): void {
    this.go("prompt_edited", { error: null });
    this.settle({ ...prompt, draft: blockers(this.state.spec!).length > 0 });
  }

  // ---------------------------------------------------------------- outputs

  /** Runs a comparison inside the SIMULATION state. */
  simulate<T>(work: () => T): T | null {
    if (!this.can("simulate")) return null;
    const valid = this.state.validation?.valid === true;
    this.go("simulate");
    try {
      const result = work();
      this.go(valid ? "simulated" : "simulated_draft");
      return result;
    } catch (e) {
      this.go("fail", { error: describe(e) });
      return null;
    }
  }

  /** Records that a file, a copy or a package left the page. */
  markExported(): void {
    const event = this.state.validation?.valid ? "export" : "export_draft";
    if (this.can(event)) this.go(event);
  }

  async importFile(bytes: Uint8Array): Promise<boolean> {
    try {
      const { spec, prompt } = await importIntent(bytes);
      this.loadSpecification(spec, prompt);
      return true;
    } catch (e) {
      this.set({ error: describe(e) });
      return false;
    }
  }

  /** Opens a saved specification in review: a person approves it again before it counts as validated. */
  loadSpecification(spec: IntentSpecification, prompt: CompiledPrompt | null): void {
    if (!this.can("import")) return;
    const extra = spec.context.find((c) => c.id === "extra");
    this.go("import", {
      spec, initial: baselineOf(spec), compiled: prompt, validation: prompt ? validateCompiled(spec, prompt) : null, versions: prompt ? [prompt] : [], error: null,
      mode: prompt?.mode ?? this.state.mode,
      draft: { ...emptyDraft(), input: spec.originalInput, additionalContext: extra?.content ?? "", targetHarness: spec.targetHarness },
    });
  }

  dismissError(): void {
    this.set({ error: null });
  }

  /** Like `can`, but tells the user when what stops them is a limit. */
  private attempt(event: CitripioEvent): boolean {
    try {
      this.go(event);
      return true;
    } catch (e) {
      if (e instanceof LimitReachedError) this.set({ error: { code: "limit", detail: event } });
      return false;
    }
  }
}

const STALE = { compiled: null, validation: null } as const;

/** The sent text may have been redacted: the specification keeps the user's own. */
function withRawMaterial(spec: IntentSpecification, req: AnalysisRequest): IntentSpecification {
  const raw = new Map(baseSpecification(req, spec.language, spec.taskType).context.map((c) => [c.id, c]));
  return { ...spec, originalInput: req.input, context: spec.context.map((c) => raw.get(c.id) ?? c) };
}

/** An imported package has no first analysis, so its questions and assumptions are reopened. */
function baselineOf(spec: IntentSpecification): IntentSpecification {
  const reopen = <T extends { resolution: string; answer: string | null }>(x: T): T => ({ ...x, resolution: "open", answer: null });
  return sync({ ...spec, ambiguities: spec.ambiguities.map(reopen), missingContext: spec.missingContext.map(reopen), assumptions: spec.assumptions.map((a) => ({ ...a, confirmed: false })) });
}

function describe(e: unknown): SessionError {
  if (e instanceof ProviderError) return { code: e.code, detail: e.detail };
  if (e instanceof SchemaError || e instanceof ZipError) return { code: "file", detail: e.message.slice(0, 400) };
  return { code: "unexpected", detail: e instanceof Error ? e.message.slice(0, 200) : "" };
}
