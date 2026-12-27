import type { ModelCall } from "./draft";
import { normalizeBaseUrl, type HttpAdapter } from "./http";
import { ProviderError, type ProviderCapabilities, type ProviderSettings } from "./types";

/**
 * Request shapes from the official documentation, checked on 2026-12-26. They use `fetch`
 * directly: one small, provider-neutral layer instead of three SDKs in the bundle.
 */
const REMOTE: ProviderCapabilities = { analyze: true, compile: true, structuredOutput: true, sendsData: true };
const LOCAL: ProviderCapabilities = { ...REMOTE, sendsData: false };

const incomplete = (detail: string) => new ProviderError("incomplete", detail);
const refusal = (detail = "") => new ProviderError("refusal", detail.slice(0, 300));
const nonEmpty = (text: string) => {
  if (!text.trim()) throw incomplete("empty answer");
  return text;
};

export const openaiAdapter: HttpAdapter = {
  id: "openai", name: "OpenAI API", capabilities: REMOTE,
  request: (s, c) => ({
    url: "https://api.openai.com/v1/responses",
    headers: { authorization: `Bearer ${s.apiKey}` },
    body: {
      model: s.model, store: false,
      input: [{ role: "system", content: c.system }, { role: "user", content: c.input }],
      text: { format: { type: "json_schema", name: c.name, schema: c.schema, strict: true } },
    },
  }),
  read(json) {
    const r = json as { status?: string; incomplete_details?: { reason?: string }; output?: { type?: string; content?: { type?: string; text?: string; refusal?: string }[] }[] };
    if (r.status === "incomplete") throw incomplete(r.incomplete_details?.reason ?? "");
    const parts = (r.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []);
    const refused = parts.find((p) => p.type === "refusal");
    if (refused) throw refusal(refused.refusal);
    return nonEmpty(parts.filter((p) => p.type === "output_text").map((p) => p.text ?? "").join(""));
  },
  check: (s) => ({ url: "https://api.openai.com/v1/models", headers: { authorization: `Bearer ${s.apiKey}` } }),
};

const anthropicHeaders = (s: ProviderSettings) => ({
  "x-api-key": s.apiKey, "anthropic-version": "2026-10-21",
  // Required by the API for calls made from a browser with the user's own key.
  "anthropic-dangerous-direct-browser-access": "true",
});

export const anthropicAdapter: HttpAdapter = {
  id: "anthropic", name: "Anthropic API", capabilities: REMOTE,
  request: (s, c) => ({
    url: "https://api.anthropic.com/v1/messages",
    headers: anthropicHeaders(s),
    body: {
      model: s.model, max_tokens: 16_000, system: c.system,
      messages: [{ role: "user", content: c.input }],
      output_config: { format: { type: "json_schema", schema: c.schema } },
    },
  }),
  read(json) {
    const r = json as { stop_reason?: string; content?: { type?: string; text?: string }[] };
    if (r.stop_reason === "refusal") throw refusal();
    if (r.stop_reason === "schema_enforcement_failed") throw new ProviderError("invalid_response", "the schema could not be enforced");
    if (r.stop_reason !== "end_turn") throw incomplete(r.stop_reason ?? "");
    return nonEmpty((r.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join(""));
  },
  check: (s) => ({ url: "https://api.anthropic.com/v1/models", headers: anthropicHeaders(s) }),
};

export const geminiAdapter: HttpAdapter = {
  id: "gemini", name: "Google Gemini API", capabilities: REMOTE,
  request: (s, c) => ({
    // The documented Api-Revision header is left out: the service rejects it in CORS preflights.
    url: "https://generativelanguage.googleapis.com/v1beta/interactions",
    headers: { "x-goog-api-key": s.apiKey },
    body: {
      model: s.model, system_instruction: c.system, input: c.input, store: false,
      response_format: { type: "text", mime_type: "application/json", schema: c.schema },
    },
  }),
  read(json) {
    const r = json as { status?: string; steps?: { type?: string; content?: { type?: string; text?: string }[] }[]; outputs?: { type?: string; text?: string }[] };
    if (r.status && r.status !== "completed") throw incomplete(r.status);
    const parts = r.steps ? r.steps.filter((x) => x.type === "model_output").flatMap((x) => x.content ?? []) : r.outputs ?? [];
    return nonEmpty(parts.filter((p) => p.type === "text").map((p) => p.text ?? "").join(""));
  },
  check: (s) => ({ url: "https://generativelanguage.googleapis.com/v1beta/models", headers: { "x-goog-api-key": s.apiKey } }),
};

export const ollamaAdapter: HttpAdapter = {
  id: "ollama", name: "Ollama", capabilities: LOCAL,
  request: (s, c) => ({
    url: `${normalizeBaseUrl(s.baseUrl)}/api/chat`, headers: {},
    body: { model: s.model, stream: false, format: c.schema, messages: [{ role: "system", content: c.system }, { role: "user", content: c.input }] },
  }),
  read(json) {
    const r = json as { done_reason?: string; message?: { content?: string } };
    if (r.done_reason === "length") throw incomplete("length");
    return nonEmpty(r.message?.content ?? "");
  },
  check: (s) => ({ url: `${normalizeBaseUrl(s.baseUrl)}/api/tags`, headers: {} }),
};

const keyHeaders = (s: ProviderSettings): Record<string, string> => (s.apiKey ? { authorization: `Bearer ${s.apiKey}` } : {});

function chatCompletions(id: "lmstudio" | "openai-compatible", name: string, capabilities: ProviderCapabilities): HttpAdapter {
  return {
    id, name, capabilities,
    request: (s, c: ModelCall) => ({
      url: `${normalizeBaseUrl(s.baseUrl)}/chat/completions`, headers: keyHeaders(s),
      body: {
        model: s.model, stream: false,
        messages: [{ role: "system", content: c.system }, { role: "user", content: c.input }],
        response_format: { type: "json_schema", json_schema: { name: c.name, strict: true, schema: c.schema } },
      },
    }),
    read(json) {
      const choice = (json as { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[] }).choices?.[0];
      if (choice?.message?.refusal) throw refusal(choice.message.refusal);
      if (choice?.finish_reason === "content_filter") throw refusal("content_filter");
      if (choice?.finish_reason === "length") throw incomplete("length");
      return nonEmpty(choice?.message?.content ?? "");
    },
    check: (s) => ({ url: `${normalizeBaseUrl(s.baseUrl)}/models`, headers: keyHeaders(s) }),
  };
}

export const lmStudioAdapter = chatCompletions("lmstudio", "LM Studio", LOCAL);
export const compatibleAdapter = chatCompletions("openai-compatible", "OpenAI-compatible endpoint", REMOTE);

/** The user's own service: receives { system, input, schema } and answers with the JSON itself. */
export const customAdapter: HttpAdapter = {
  id: "custom", name: "Custom Provider", capabilities: { ...REMOTE, structuredOutput: false },
  request: (s, c) => ({
    url: normalizeBaseUrl(s.baseUrl), headers: keyHeaders(s),
    body: { system: c.system, input: c.input, schema: c.schema, ...(s.model ? { model: s.model } : {}) },
  }),
  read: (json) => JSON.stringify(json),
  check: () => null,
};

/** Codex App Server through the local companion, which owns the instructions and the schema. */
export const codexAdapter: HttpAdapter = {
  id: "codex", name: "Codex App Server", capabilities: REMOTE,
  request: (s, c) => ({
    url: `${companionUrl(s.baseUrl)}/${c.name === "compiled_prompt" ? "compile" : "analyze"}`,
    headers: { authorization: `Bearer ${s.apiKey}` },
    body: { input: c.input },
  }),
  read: (json) => nonEmpty(String((json as { text?: unknown }).text ?? "")),
  check: (s) => ({ url: `${companionUrl(s.baseUrl)}/health`, headers: { authorization: `Bearer ${s.apiKey}` } }),
  verify(json) {
    if ((json as { codex?: { signedIn?: boolean } }).codex?.signedIn !== true) throw new ProviderError("auth", "run `codex login` in your terminal first");
  },
};

export function companionUrl(raw: string): string {
  const url = normalizeBaseUrl(raw);
  if (!url.startsWith("http://")) throw new ProviderError("bad_url", "the companion only runs on this computer");
  return url;
}
