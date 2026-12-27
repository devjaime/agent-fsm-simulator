import { compilePrompt, validateCompiled } from "../compile";
import { analyzeOffline } from "../heuristics";
import {
  anthropicAdapter, codexAdapter, compatibleAdapter, customAdapter, geminiAdapter, lmStudioAdapter, ollamaAdapter, openaiAdapter,
} from "./adapters";
import { httpProvider, type FetchLike, type HttpAdapter } from "./http";
import { ProviderError, type AIProvider, type ProviderId, type ProviderSettings } from "./types";

export type AuthMethod = "none" | "api-key" | "optional-key" | "official-client" | "companion-token";
/** Can a personal plan (ChatGPT, Claude, Gemini) pay for it? */
export type SubscriptionUse = "yes" | "no" | "manual" | "not-applicable";
export type ExtraCost = "none" | "api-usage" | "plan-limits" | "depends";
export type BrowserUse = "yes" | "needs-setup" | "companion";

/** Facts for the "Connect your AI" screen. Sources and dates: docs/citripio/providers.md. */
export interface ProviderInfo {
  id: ProviderId;
  name: string;
  auth: AuthMethod;
  subscription: SubscriptionUse;
  cost: ExtraCost;
  browser: BrowserUse;
  local: boolean;
  docs: string | null;
  defaults: Pick<ProviderSettings, "baseUrl" | "model">;
  adapter: HttpAdapter | null;
}

const info = (id: ProviderId, name: string, rest: Omit<ProviderInfo, "id" | "name" | "defaults" | "adapter"> & { baseUrl?: string; model?: string; adapter?: HttpAdapter }): ProviderInfo => {
  const { baseUrl = "", model = "", adapter = null, ...facts } = rest;
  return { id, name, ...facts, defaults: { baseUrl, model }, adapter };
};

export const PROVIDERS: readonly ProviderInfo[] = [
  info("offline", "Offline Heuristic Engine", { auth: "none", subscription: "not-applicable", cost: "none", browser: "yes", local: false, docs: null }),
  info("manual", "Manual Harness Mode", { auth: "official-client", subscription: "manual", cost: "plan-limits", browser: "yes", local: false, docs: null }),
  info("codex", "Codex App Server", {
    auth: "companion-token", subscription: "yes", cost: "plan-limits", browser: "companion", local: true,
    docs: "https://learn.chatgpt.com/docs/app-server", baseUrl: "http://127.0.0.1:4517", adapter: codexAdapter,
  }),
  info("openai", "OpenAI API", {
    auth: "api-key", subscription: "no", cost: "api-usage", browser: "yes", local: false,
    docs: "https://developers.openai.com/api/docs/guides/structured-outputs", model: "gpt-6.3-astra", adapter: openaiAdapter,
  }),
  info("anthropic", "Anthropic API", {
    auth: "api-key", subscription: "no", cost: "api-usage", browser: "yes", local: false,
    docs: "https://platform.claude.com/docs/en/build-with-claude/structured-outputs", model: "claude-opus-5-6", adapter: anthropicAdapter,
  }),
  info("gemini", "Google Gemini API", {
    auth: "api-key", subscription: "no", cost: "api-usage", browser: "yes", local: false,
    docs: "https://aistudio.google.com/docs/structured-output", model: "gemini-helium", adapter: geminiAdapter,
  }),
  info("ollama", "Ollama", {
    auth: "none", subscription: "not-applicable", cost: "none", browser: "needs-setup", local: true,
    docs: "https://docs.ollama.com/capabilities/structured-outputs", baseUrl: "http://localhost:11434", adapter: ollamaAdapter,
  }),
  info("lmstudio", "LM Studio", {
    auth: "none", subscription: "not-applicable", cost: "none", browser: "needs-setup", local: true,
    docs: "https://lmstudio.ai/docs/developer/openai-compat/structured-output", baseUrl: "http://localhost:1234/v1", adapter: lmStudioAdapter,
  }),
  info("openai-compatible", "OpenAI-compatible endpoint", {
    auth: "optional-key", subscription: "no", cost: "depends", browser: "needs-setup", local: false, docs: null, adapter: compatibleAdapter,
  }),
  info("custom", "Custom Provider", {
    auth: "optional-key", subscription: "no", cost: "depends", browser: "needs-setup", local: false, docs: null, adapter: customAdapter,
  }),
];

export function providerInfo(id: string): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];
}

export function defaultProviderSettings(id: string): ProviderSettings {
  return { apiKey: "", ...providerInfo(id).defaults };
}

/** Whether there is enough to try a call. It says nothing about the connection working. */
export function isConfigured(p: ProviderInfo, s: ProviderSettings): boolean {
  if (!p.adapter) return true;
  if ((p.auth === "api-key" || p.auth === "companion-token") && !s.apiKey.trim()) return false;
  if (p.id === "codex") return s.baseUrl.trim() !== "";
  if (p.id !== "custom" && !s.model.trim()) return false;
  return !["ollama", "lmstudio", "openai-compatible", "custom"].includes(p.id) || s.baseUrl.trim() !== "";
}

const offline: AIProvider = {
  id: "offline", name: "Offline Heuristic Engine",
  capabilities: { analyze: true, compile: true, structuredOutput: true, sendsData: false },
  isAvailable: async () => true,
  analyzeIntent: async (req) => analyzeOffline(req),
  compilePrompt: async (spec, o) => compilePrompt(spec, o?.mode ?? "specification"),
  validatePrompt: async ({ spec, prompt }) => validateCompiled(spec, prompt),
};

/** The user carries the request and the answer, so there is no analysis to call. */
const manual: AIProvider = {
  ...offline, id: "manual", name: "Manual Harness Mode",
  capabilities: { analyze: false, compile: true, structuredOutput: false, sendsData: false },
  analyzeIntent: async () => {
    throw new ProviderError("unavailable", "export the request and import the answer");
  },
};

export type CheckedProvider = AIProvider & { check?(signal?: AbortSignal): Promise<{ verified: boolean; models: string[] }> };

export function createProvider(id: string, settings: ProviderSettings, fetchFn?: FetchLike): CheckedProvider {
  const p = providerInfo(id);
  if (!p.adapter) return p.id === "manual" ? manual : offline;
  return httpProvider(p.adapter, { ...settings, apiKey: settings.apiKey.trim(), model: settings.model.trim() }, fetchFn);
}
