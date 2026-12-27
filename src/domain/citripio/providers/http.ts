import { validateCompiled } from "../compile";
import { blockers } from "../spec";
import { redactSecrets } from "../privacy";
import { analysisCall, compileCall, markdownFrom, specificationFrom, type ModelCall } from "./draft";
import { ProviderError, type AIProvider, type ProviderCapabilities, type ProviderErrorCode, type ProviderId, type ProviderSettings } from "./types";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface HttpRequest {
  url: string;
  headers: Record<string, string>;
  body?: unknown;
}

/** One service: how to ask, how to read the answer, and how to check the connection for free. */
export interface HttpAdapter {
  id: ProviderId;
  name: string;
  capabilities: ProviderCapabilities;
  request(settings: ProviderSettings, call: ModelCall): HttpRequest;
  /** Returns the text of the answer, or throws when it was refused or cut short. */
  read(json: unknown): string;
  /** A request that spends no tokens. Null when the service has none. */
  check(settings: ProviderSettings): HttpRequest | null;
  /** Throws when the service answered but cannot be used yet. */
  verify?(json: unknown): void;
}

const LOOPBACK = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;
const isLoopback = (url: string) => LOOPBACK.test(new URL(url).hostname);

/** HTTPS anywhere, plain HTTP only on this computer: a key must not travel in the clear. */
export function normalizeBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ProviderError("bad_url", "not a valid URL");
  }
  if (url.username || url.password) throw new ProviderError("bad_url", "credentials are not allowed in the URL");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback(url.href))) throw new ProviderError("bad_url", "use https, or http only for this computer");
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export const DEFAULT_TIMEOUT = 180_000;

const STATUS: Record<number, ProviderErrorCode> = { 401: "auth", 403: "auth", 408: "timeout", 429: "rate_limit" };

async function send(request: HttpRequest, fetchFn: FetchLike, secret: string, signal?: AbortSignal, timeout = DEFAULT_TIMEOUT): Promise<unknown> {
  const limit = AbortSignal.timeout(timeout);
  const hide = (s: string) => redactSecrets(secret ? s.replaceAll(secret, "[REDACTED]") : s).slice(0, 300);
  try {
    const res = await fetchFn(request.url, {
      method: request.body === undefined ? "GET" : "POST",
      headers: request.body === undefined ? request.headers : { "content-type": "application/json", ...request.headers },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
      credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
      // Lets Chrome ask for permission to reach this computer instead of blocking mixed content.
      ...(isLoopback(request.url) ? { targetAddressSpace: "loopback" } : {}),
    } as RequestInit);
    const text = await res.text();
    if (!res.ok) throw new ProviderError(STATUS[res.status] ?? "http", hide(`${res.status} ${errorMessage(text)}`));
    try {
      return JSON.parse(text);
    } catch {
      throw new ProviderError("invalid_response", "the service did not return JSON");
    }
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (signal?.aborted) throw new ProviderError("cancelled");
    if (limit.aborted) throw new ProviderError("timeout");
    // Browsers report CORS, DNS, refused connections and blocked mixed content the same way.
    throw new ProviderError("network", hide(e instanceof Error ? e.message : ""));
  }
}

function errorMessage(body: string): string {
  try {
    const { error } = JSON.parse(body) as { error?: { message?: unknown } | string };
    const message = typeof error === "string" ? error : error?.message;
    return typeof message === "string" ? message : "";
  } catch {
    return "";
  }
}

export function httpProvider(adapter: HttpAdapter, settings: ProviderSettings, fetchFn: FetchLike = (u, i) => fetch(u, i), timeout?: number): AIProvider & { check(signal?: AbortSignal): Promise<{ verified: boolean; models: string[] }> } {
  const ask = async (call: ModelCall, signal?: AbortSignal) => adapter.read(await send(adapter.request(settings, call), fetchFn, settings.apiKey, signal, timeout));
  const check = async (signal?: AbortSignal) => {
    const request = adapter.check(settings);
    if (!request) return { verified: false, models: [] };
    const json = await send(request, fetchFn, settings.apiKey, signal, 30_000);
    adapter.verify?.(json);
    return { verified: true, models: modelNames(json) };
  };
  return {
    id: adapter.id, name: adapter.name, capabilities: adapter.capabilities, check,
    isAvailable: async (o) => check(o?.signal).then(() => true, () => false),
    analyzeIntent: async (req, o) => specificationFrom(await ask(analysisCall(req), o?.signal), req),
    compilePrompt: async (spec, o) => {
      const mode = o?.mode ?? "specification";
      return { mode, markdown: markdownFrom(await ask(compileCall(spec, mode), o?.signal)), engine: adapter.id, draft: blockers(spec).length > 0 };
    },
    // The same rules for every engine: a model does not grade its own prompt.
    validatePrompt: async ({ spec, prompt }) => validateCompiled(spec, prompt),
  };
}

function modelNames(json: unknown): string[] {
  const o = (json ?? {}) as { data?: unknown; models?: unknown };
  const list = Array.isArray(o.data) ? o.data : Array.isArray(o.models) ? o.models : [];
  return list
    .map((m: { id?: unknown; name?: unknown }) => m?.id ?? m?.name)
    .filter((n): n is string => typeof n === "string")
    .map((n) => n.replace(/^models\//, "").slice(0, 120))
    .slice(0, 200);
}

/** Tells the companion to stop. It closes its port and the page forgets the token. */
export async function disconnectCompanion(url: string, token: string, fetchFn: FetchLike = (u, i) => fetch(u, i)): Promise<void> {
  await send({ url: `${normalizeBaseUrl(url)}/disconnect`, headers: { authorization: `Bearer ${token}` }, body: {} }, fetchFn, token, undefined, 5_000);
}
