/**
 * Model profiles.
 *
 * Two kinds of numbers live here:
 * - Specs (context window, max output, price): "official" for Claude (Anthropic API model
 *   table, cached 2026-11-03); "reported" for other vendors (gathered from vendor pages and
 *   pricing aggregators in December 2026 — they disagree on some figures, verify before use).
 * - Behavior parameters (reliability, loop tendency, brief quality, quality horizon, tool
 *   capacity, speed) are GAME ASSUMPTIONS that drive the simulation. Not benchmark results.
 */
export type ModelFamily = "claude" | "openai" | "google" | "chinese" | "hypothetical";
export type SpecStatus = "official" | "reported" | "hypothetical";

export interface LongContextPricing {
  /** Input tokens above which the whole request is billed at the long-context rate. */
  above: number;
  priceIn: number;
  priceOut: number;
}

/**
 * A Loop Transformer runs a block of weight-shared layers more than once per token: more
 * depth with the same parameters. Structure comes from the vendor; see each field for the rest.
 */
export interface LoopTransformer {
  /** Layers that run once, before the looped block. */
  prelude: number;
  /** Weight-shared layers that run `passes` times. */
  block: number;
  /** Layers that run once, after the looped block. */
  coda: number;
  passes: number;
  /** Tokens of KV cache each extra pass keeps, instead of a copy of the whole context. */
  kvWindow: number;
  /** Share of thinking tokens saved because reasoning moves into the loop (0..1). */
  thinkingCut: number;
  /** Game assumption: how much less a hard step hurts, thanks to the second pass (0..1). */
  hardStepRelief: number;
  /** Game assumption: chance that a thinking turn becomes "marathon thinking". */
  marathonChance: number;
  /** Game assumption: how many times longer a marathon is. */
  marathonFactor: { min: number; max: number };
  /** Game assumption: share of the remaining failure odds a marathon removes from the next step. */
  marathonGain: number;
}

export interface ModelProfile {
  id: string;
  name: string;
  short: string;
  vendor: string;
  family: ModelFamily;
  /** Max input context, tokens. */
  contextWindow: number;
  /** Max output per response, tokens. */
  maxOutput: number;
  /** USD per 1M input tokens. */
  priceIn: number;
  /** USD per 1M output tokens. */
  priceOut: number;
  /** Higher rates for long prompts (OpenAI and Gemini bill this way). */
  longContext?: LongContextPricing;
  /** Price of a cache read as a share of the input price. Default: 0.1. */
  cacheRate?: number;
  /** Set for looped architectures (GLM-5.4). */
  loop?: LoopTransformer;
  /** Output tokens per simulated second. */
  speed: number;
  /** Fixed seconds of latency per model call. */
  latency: number;
  /** Base probability that a tool call moves the task forward (0..1). */
  reliability: number;
  /** How easily the model gets stuck repeating a failing action (0..1). */
  loopTendency: number;
  /** Probability that a delegation brief is good enough for a cold-start subagent (0..1). */
  delegationSkill: number;
  /** Tokens of context after which quality starts to degrade ("context rot"). */
  qualityHorizon: number;
  /** Number of tool definitions the model handles before tool selection degrades. */
  toolCapacity: number;
  specs: SpecStatus;
  source: string;
}

const CLAUDE = "https://platform.claude.com/docs/en/about-claude/models (cached 2026-11-03)";
const OPENAI = "https://developers.openai.com/api/docs/models (reported Dec 2026)";
const GEMINI = "https://www.morphllm.com/gemini-api-pricing (aggregator, Dec 2026 — 1M vs 2M context disputed)";
const GEMINI4 = "https://aistudio.google.com/docs/pricing · https://aistudio.google.com/docs/models (official, Dec 2026)";
const ZAI = "https://docs.z.ai/guides/llm/glm-5.4 · https://docs.z.ai/guides/overview/pricing · https://huggingface.co/zai-org/GLM-5.4 (official, Dec 2026)";
const CN = "https://devtk.ai/en/blog/chinese-ai-models-api-pricing-2026/ · https://convika.com/guides/chinese-ai-models/ (aggregators, Nov 2026)";

export const DEFAULT_MODELS: readonly ModelProfile[] = [
  // ---- Anthropic (official specs)
  {
    id: "claude-fable-5-2", name: "Claude Fable 5.2", short: "Fable 5.2", vendor: "Anthropic", family: "claude",
    contextWindow: 1_000_000, maxOutput: 128_000, priceIn: 8, priceOut: 40,
    speed: 55, latency: 3, reliability: 0.95, loopTendency: 0.04, delegationSkill: 0.95,
    qualityHorizon: 500_000, toolCapacity: 140, specs: "official", source: CLAUDE,
  },
  {
    id: "claude-opus-5-5", name: "Claude Opus 5.5", short: "Opus 5.5", vendor: "Anthropic", family: "claude",
    contextWindow: 1_000_000, maxOutput: 128_000, priceIn: 4, priceOut: 20,
    speed: 70, latency: 2, reliability: 0.93, loopTendency: 0.06, delegationSkill: 0.92,
    qualityHorizon: 400_000, toolCapacity: 120, specs: "official", source: CLAUDE,
  },
  {
    id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", short: "Sonnet 5.5", vendor: "Anthropic", family: "claude",
    contextWindow: 1_000_000, maxOutput: 128_000, priceIn: 2, priceOut: 10,
    speed: 110, latency: 1.5, reliability: 0.88, loopTendency: 0.1, delegationSkill: 0.85,
    qualityHorizon: 300_000, toolCapacity: 90, specs: "official", source: CLAUDE,
  },
  {
    id: "claude-haiku-5-5", name: "Claude Haiku 5.5", short: "Haiku 5.5", vendor: "Anthropic", family: "claude",
    contextWindow: 1_000_000, maxOutput: 128_000, priceIn: 0.1, priceOut: 0.5,
    speed: 200, latency: 1, reliability: 0.77, loopTendency: 0.18, delegationSkill: 0.65,
    qualityHorizon: 150_000, toolCapacity: 50, specs: "official", source: CLAUDE,
  },
  // ---- OpenAI (reported)
  {
    id: "gpt-6-2-astra", name: "GPT-6.2 Astra", short: "GPT-6.2 Astra", vendor: "OpenAI", family: "openai",
    contextWindow: 1_050_000, maxOutput: 128_000, priceIn: 8, priceOut: 40,
    longContext: { above: 272_000, priceIn: 16, priceOut: 60 },
    speed: 60, latency: 3, reliability: 0.94, loopTendency: 0.05, delegationSkill: 0.93,
    qualityHorizon: 450_000, toolCapacity: 130, specs: "reported", source: OPENAI,
  },
  {
    id: "gpt-6-2-sol", name: "GPT-6.2 Sol", short: "GPT-6.2 Sol", vendor: "OpenAI", family: "openai",
    contextWindow: 1_050_000, maxOutput: 128_000, priceIn: 2, priceOut: 10,
    longContext: { above: 272_000, priceIn: 4, priceOut: 15 },
    speed: 110, latency: 1.5, reliability: 0.89, loopTendency: 0.09, delegationSkill: 0.86,
    qualityHorizon: 300_000, toolCapacity: 90, specs: "reported", source: OPENAI,
  },
  // ---- Google (Gemini 4: official prices and limits; behavior fields are game assumptions)
  {
    // "Our strongest reasoning model". Argon requests route here from 2026-12-15.
    id: "gemini-4-carbon", name: "Gemini 4 Carbon", short: "Gemini 4 Carbon", vendor: "Google", family: "google",
    contextWindow: 1_048_576, maxOutput: 65_536, priceIn: 4, priceOut: 20,
    speed: 60, latency: 3, reliability: 0.94, loopTendency: 0.05, delegationSkill: 0.93,
    qualityHorizon: 450_000, toolCapacity: 130, specs: "official", source: GEMINI4,
  },
  {
    // "Frontier-level intelligence with fast end-to-end task completion"; speed "Moderate".
    id: "gemini-4-neon", name: "Gemini 4 Neon", short: "Gemini 4 Neon", vendor: "Google", family: "google",
    contextWindow: 1_048_576, maxOutput: 65_536, priceIn: 3, priceOut: 15,
    speed: 85, latency: 2, reliability: 0.92, loopTendency: 0.06, delegationSkill: 0.9,
    qualityHorizon: 400_000, toolCapacity: 120, specs: "official", source: GEMINI4,
  },
  {
    // Default general-purpose model: "cutting-edge intelligence to everyone, with speed and efficiency"; speed "Fast".
    id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", short: "Gemini 4 Hydrogen", vendor: "Google", family: "google",
    contextWindow: 1_048_576, maxOutput: 65_536, priceIn: 1.5, priceOut: 7.5,
    speed: 160, latency: 1.2, reliability: 0.88, loopTendency: 0.09, delegationSkill: 0.84,
    qualityHorizon: 300_000, toolCapacity: 90, specs: "official", source: GEMINI4,
  },
  // ---- Google (reported)
  {
    id: "gemini-3-1-pro", name: "Gemini 3.1 Pro", short: "Gemini 3.1 Pro", vendor: "Google", family: "google",
    contextWindow: 1_000_000, maxOutput: 64_000, priceIn: 2, priceOut: 12,
    longContext: { above: 200_000, priceIn: 4, priceOut: 24 },
    speed: 100, latency: 2, reliability: 0.9, loopTendency: 0.09, delegationSkill: 0.85,
    qualityHorizon: 350_000, toolCapacity: 90, specs: "reported", source: GEMINI,
  },
  {
    id: "gemini-3-8-flash", name: "Gemini 3.8 Flash", short: "Gemini 3.8 Flash", vendor: "Google", family: "google",
    contextWindow: 1_000_000, maxOutput: 64_000, priceIn: 0.75, priceOut: 3.75,
    speed: 220, latency: 1, reliability: 0.84, loopTendency: 0.13, delegationSkill: 0.75,
    qualityHorizon: 200_000, toolCapacity: 70, specs: "reported", source: `${GEMINI} · promo price until 2026-12-31`,
  },
  // ---- Z.ai (official specs; loop structure from config.json, behavior from its docs)
  {
    // First flagship Loop Transformer: layers 27-54 run twice. Speed is the documented peak-load
    // rate (70-80 tok/s; up to 200 off-peak). Thinking is 10-14% shorter in Z.ai's 30B ablation,
    // and "overly long marathon thinking" that improves accuracy is its documented limitation.
    id: "glm-5-4", name: "GLM-5.4 (Z.ai)", short: "GLM-5.4", vendor: "Zhipu / Z.ai", family: "chinese",
    contextWindow: 1_048_576, maxOutput: 128_000, priceIn: 1.4, priceOut: 4.4, cacheRate: 0.26 / 1.4,
    speed: 75, latency: 2.5, reliability: 0.88, loopTendency: 0.1, delegationSkill: 0.8,
    qualityHorizon: 250_000, toolCapacity: 80, specs: "official", source: ZAI,
    loop: {
      prelude: 26, block: 28, coda: 24, passes: 2, kvWindow: 128, thinkingCut: 0.12,
      hardStepRelief: 0.2, marathonChance: 0.05, marathonFactor: { min: 6, max: 14 }, marathonGain: 0.5,
    },
  },
  // ---- Other Chinese labs (reported)
  {
    id: "kimi-k3-1-pro", name: "Kimi K3.1 Pro", short: "Kimi K3.1", vendor: "Moonshot", family: "chinese",
    contextWindow: 1_000_000, maxOutput: 64_000, priceIn: 2, priceOut: 10,
    speed: 60, latency: 2, reliability: 0.88, loopTendency: 0.1, delegationSkill: 0.82,
    qualityHorizon: 250_000, toolCapacity: 90, specs: "reported", source: CN,
  },
  {
    id: "qwen-3-8-max", name: "Qwen3.8 Max", short: "Qwen3.8 Max", vendor: "Alibaba", family: "chinese",
    contextWindow: 1_000_000, maxOutput: 131_072, priceIn: 2, priceOut: 6,
    speed: 70, latency: 2, reliability: 0.87, loopTendency: 0.11, delegationSkill: 0.8,
    qualityHorizon: 250_000, toolCapacity: 80, specs: "reported", source: CN,
  },
  {
    id: "deepseek-v4-1-flash", name: "DeepSeek V4.1 Flash", short: "DeepSeek V4.1", vendor: "DeepSeek", family: "chinese",
    contextWindow: 1_000_000, maxOutput: 64_000, priceIn: 0.3, priceOut: 1.2,
    speed: 90, latency: 2, reliability: 0.83, loopTendency: 0.13, delegationSkill: 0.72,
    qualityHorizon: 200_000, toolCapacity: 60, specs: "reported", source: `${CN} · peak price (off-peak is ~half)`,
  },
  {
    id: "minimax-m3", name: "MiniMax M3", short: "MiniMax M3", vendor: "MiniMax", family: "chinese",
    contextWindow: 1_000_000, maxOutput: 64_000, priceIn: 0.3, priceOut: 1.2,
    speed: 100, latency: 1.5, reliability: 0.82, loopTendency: 0.14, delegationSkill: 0.72,
    qualityHorizon: 200_000, toolCapacity: 60, specs: "reported", source: CN,
  },
  // ---- Teaching profile
  {
    id: "small-128k", name: "128K-window model (hypothetical)", short: "128K model", vendor: "—", family: "hypothetical",
    contextWindow: 128_000, maxOutput: 32_000, priceIn: 0.3, priceOut: 1.2,
    speed: 80, latency: 2, reliability: 0.82, loopTendency: 0.14, delegationSkill: 0.7,
    qualityHorizon: 64_000, toolCapacity: 50, specs: "hypothetical",
    source: "Not a real product: a typical older/local 128K-window model, to see overflow in action",
  },
];

export function cloneModels(): ModelProfile[] {
  return DEFAULT_MODELS.map((m) => ({ ...m, longContext: m.longContext ? { ...m.longContext } : undefined }));
}

export function findModel(models: readonly ModelProfile[], id: string): ModelProfile {
  const m = models.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown model: ${id}`);
  return m;
}

/** USD of one request. Cache reads are billed at the model's cache rate. */
export function requestCost(m: ModelProfile, tokens: { cached: number; fresh: number; out: number }): number {
  const price = priceFor(m, tokens.cached + tokens.fresh);
  return ((tokens.cached * (m.cacheRate ?? 0.1) + tokens.fresh) * price.in + tokens.out * price.out) / 1_000_000;
}

/** Input/output price that applies to a request of `inputTokens`. */
export function priceFor(m: ModelProfile, inputTokens: number): { in: number; out: number } {
  if (m.longContext && inputTokens > m.longContext.above) return { in: m.longContext.priceIn, out: m.longContext.priceOut };
  return { in: m.priceIn, out: m.priceOut };
}
