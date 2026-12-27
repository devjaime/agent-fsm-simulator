import type { AnalysisRequest } from "../spec";
import type { CompiledPrompt, CompileMode, IntentSpecification, ValidationResult } from "../types";

export const PROVIDER_IDS = [
  "offline", "manual", "openai", "anthropic", "gemini", "codex", "ollama", "lmstudio", "openai-compatible", "custom",
] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface ProviderCapabilities {
  analyze: boolean;
  compile: boolean;
  /** The service enforces the JSON Schema. Citripio validates the answer in any case. */
  structuredOutput: boolean;
  /** Text leaves this device. */
  sendsData: boolean;
}

export interface ValidationRequest {
  spec: IntentSpecification;
  prompt: CompiledPrompt;
}

export interface CallOptions {
  signal?: AbortSignal;
}

/** The engine that interprets the text. It knows nothing about the harness the result is for. */
export interface AIProvider {
  id: ProviderId;
  name: string;
  capabilities: ProviderCapabilities;
  /** Contacts the service, so call it only when the user asks. */
  isAvailable(options?: CallOptions): Promise<boolean>;
  analyzeIntent(input: AnalysisRequest, options?: CallOptions): Promise<IntentSpecification>;
  compilePrompt(input: IntentSpecification, options?: CallOptions & { mode?: CompileMode }): Promise<CompiledPrompt>;
  validatePrompt(input: ValidationRequest): Promise<ValidationResult>;
}

/** Held in memory for the life of the page. Never written to storage or to an exported file. */
export interface ProviderSettings {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export const PROVIDER_ERRORS = [
  "auth", "rate_limit", "network", "timeout", "cancelled", "incomplete", "refusal", "invalid_response", "http", "unavailable", "bad_url",
] as const;
export type ProviderErrorCode = (typeof PROVIDER_ERRORS)[number];

export class ProviderError extends Error {
  constructor(readonly code: ProviderErrorCode, readonly detail = "") {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "ProviderError";
  }
}
