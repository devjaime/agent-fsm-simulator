import type { Loadout } from "./catalog";

/**
 * A snapshot of a real local agent harness (Claude Code, OpenCode, Codex), produced by
 * `npm run scan` (scripts/scan-harness.mjs). It holds names, counts and measured token
 * sizes only — never secrets, env values or commands.
 */
export const PROFILE_SCHEMA = "agent-fsm.harness-profile/v1";

export const HARNESS_IDS = ["claude-code", "opencode", "codex"] as const;
export type HarnessId = (typeof HARNESS_IDS)[number];

export interface NamedTokens {
  name: string;
  tokens: number;
}

export interface HarnessScan {
  harness: HarnessId;
  label: string;
  found: boolean;
  memory: NamedTokens[];
  skills: NamedTokens[];
  agents: NamedTokens[];
  commands: NamedTokens[];
  plugins: string[];
  mcpServers: string[];
  /** Hook event name → number of hook commands registered. */
  hooks: Record<string, number>;
}

export interface HarnessProfile {
  schema: typeof PROFILE_SCHEMA;
  generatedAt: string;
  host: string;
  harnesses: HarnessScan[];
}

const sum = (xs: NamedTokens[]) => xs.reduce((a, b) => a + b.tokens, 0);

function isNamedTokens(x: unknown): x is NamedTokens {
  const o = x as NamedTokens;
  return typeof o === "object" && o !== null && typeof o.name === "string" && Number.isFinite(o.tokens) && o.tokens >= 0;
}

/** Validates untrusted JSON (a file the user loads) into a profile, or throws with a reason. */
export function parseProfile(raw: unknown): HarnessProfile {
  const p = raw as HarnessProfile;
  if (typeof p !== "object" || p === null) throw new Error("not a JSON object");
  if (p.schema !== PROFILE_SCHEMA) throw new Error(`expected schema "${PROFILE_SCHEMA}"`);
  if (!Array.isArray(p.harnesses)) throw new Error("missing harnesses[]");
  const harnesses = p.harnesses.map((h, i) => {
    if (!HARNESS_IDS.includes(h.harness)) throw new Error(`harnesses[${i}].harness is unknown`);
    const lists = ["memory", "skills", "agents", "commands"] as const;
    for (const k of lists) {
      if (!Array.isArray(h[k]) || !h[k].every(isNamedTokens)) throw new Error(`harnesses[${i}].${k} is invalid`);
    }
    if (!Array.isArray(h.plugins) || !h.plugins.every((x) => typeof x === "string")) throw new Error(`harnesses[${i}].plugins is invalid`);
    if (!Array.isArray(h.mcpServers) || !h.mcpServers.every((x) => typeof x === "string")) throw new Error(`harnesses[${i}].mcpServers is invalid`);
    const hooks: Record<string, number> = {};
    for (const [k, v] of Object.entries(h.hooks ?? {})) if (Number.isFinite(v) && v > 0) hooks[String(k)] = Number(v);
    return {
      harness: h.harness,
      label: String(h.label ?? h.harness),
      found: Boolean(h.found),
      memory: h.memory, skills: h.skills, agents: h.agents, commands: h.commands,
      plugins: h.plugins, mcpServers: h.mcpServers, hooks,
    } satisfies HarnessScan;
  });
  return { schema: PROFILE_SCHEMA, generatedAt: String(p.generatedAt ?? ""), host: String(p.host ?? "local"), harnesses };
}

/** Turn one scanned harness into a simulation loadout (counts + measured startup sizes). */
export function loadoutFromScan(scan: HarnessScan, base: Loadout): Loadout {
  return {
    ...base,
    skills: scan.skills.length,
    mcpServers: scan.mcpServers.length,
    plugins: scan.plugins.length,
    agents: scan.agents.length,
    commands: scan.commands.length,
    hooks: {
      ...base.hooks,
      // A PreToolUse hook is the closest real analogue of the simulated safety guard.
      safetyGuard: (scan.hooks.PreToolUse ?? 0) > 0 || (scan.hooks.pre_tool_use ?? 0) > 0,
    },
    measured: {
      harness: scan.label,
      memoryTokens: sum(scan.memory),
      skillMetaTokens: sum(scan.skills),
      agentTokens: sum(scan.agents),
      commandTokens: sum(scan.commands),
    },
  };
}
