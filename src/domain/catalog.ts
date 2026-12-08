/**
 * Component catalog modeled after the categories published by claude-code-templates
 * (aitmpl.com): agents, commands, skills, MCPs, hooks, plugins, mods, loops, settings.
 * Token costs are rough game assumptions meant to show the ORDER OF MAGNITUDE each
 * component adds to a context window, not exact measurements.
 */
export type Role = "orchestrator" | "subagent";
export type DelegationPolicy = "never" | "auto" | "always";

export interface Hooks {
  /** Stop/PostToolUse hook that detects repeated failing actions and forces a new strategy. */
  loopGuard: boolean;
  /** Hook that warns when context passes 60% and triggers a proactive compaction. */
  contextMonitor: boolean;
  /** PreToolUse hook that blocks destructive commands (costs a little latency per call). */
  safetyGuard: boolean;
}

/** Token sizes measured from a real local harness (see scripts/scan-harness.mjs). */
export interface Measured {
  harness: string;
  memoryTokens: number;
  skillMetaTokens: number;
  agentTokens: number;
  commandTokens: number;
}

export interface Loadout {
  skills: number;
  mcpServers: number;
  plugins: number;
  agents: number;
  commands: number;
  mods: number;
  hooks: Hooks;
  /** When set, startup sizes come from a scanned harness instead of per-item estimates. */
  measured?: Measured;
}

export interface HarnessSettings {
  autoCompact: boolean;
  /** Fill ratio (0..1) that triggers auto-compaction. */
  compactThreshold: number;
  promptCaching: boolean;
  /** Defer MCP tool schemas and load them on demand via a search tool. */
  toolSearch: boolean;
  delegation: DelegationPolicy;
  maxParallel: number;
  maxTurns: number;
  /** "Keep retrying until green" loop template: more persistence, slower loop escape. */
  autoRetryLoop: boolean;
  budgetUsd: number;
}

export const TOKENS = {
  orchestratorBase: 12_000, // system prompt + built-in tool schemas
  claudeMd: 2_500,
  subagentBase: 8_000,
  skillMetadata: 120,
  skillBody: 2_500,
  mcpToolsPerServer: 8,
  mcpToolSchema: 550,
  mcpDeferredPerServer: 250,
  toolSearchTool: 800,
  plugin: 1_800,
  pluginManifest: 300,
  agentDescription: 180,
  commandDescription: 60,
  brief: 1_500,
  hookInjection: 150,
  builtInTools: 18,
} as const;

export interface ComponentInfo {
  key: keyof Omit<Loadout, "hooks" | "measured">;
  label: string;
  max: number;
  note: string;
}

export const COMPONENTS: readonly ComponentInfo[] = [
  { key: "skills", label: "Skills", max: 80, note: "Only metadata (~120 tok) loads up front; the body (~2.5k) loads when used — progressive disclosure." },
  { key: "mcpServers", label: "MCP servers", max: 40, note: "Each server ships ~8 tool schemas (~4.4k tok) into EVERY turn unless tool search defers them." },
  { key: "plugins", label: "Plugins", max: 20, note: "Bundles of agents + commands + skills metadata (~1.8k tok each)." },
  { key: "agents", label: "Subagent defs", max: 40, note: "Descriptions in the orchestrator (~180 tok each). A matching specialist improves subagent reliability." },
  { key: "commands", label: "Slash commands", max: 80, note: "Short descriptions (~60 tok each) in the main thread." },
  { key: "mods", label: "Mods (UI)", max: 10, note: "UI-side mods (status lines, panels) cost 0 model tokens." },
];

export function defaultLoadout(): Loadout {
  return {
    skills: 12,
    mcpServers: 3,
    plugins: 2,
    agents: 4,
    commands: 10,
    mods: 1,
    hooks: { loopGuard: false, contextMonitor: false, safetyGuard: true },
  };
}

export function defaultSettings(): HarnessSettings {
  return {
    autoCompact: true,
    compactThreshold: 0.8,
    promptCaching: true,
    toolSearch: false,
    delegation: "auto",
    maxParallel: 4,
    maxTurns: 80,
    autoRetryLoop: false,
    budgetUsd: 25,
  };
}

export type StartupKey =
  | "orchestratorBase" | "memory" | "subagentBase" | "skills" | "mcp" | "mcpDeferred"
  | "plugins" | "agents" | "commands" | "mods";

export interface TokenBreakdown {
  total: number;
  items: { key: StartupKey; n: number; tokens: number }[];
}

/** Startup context an agent pays on every turn before doing any work. */
export function startupTokens(l: Loadout, s: HarnessSettings, role: Role): TokenBreakdown {
  const m = l.measured;
  const items: TokenBreakdown["items"] = [];
  if (role === "orchestrator") {
    items.push({ key: "orchestratorBase", n: 1, tokens: TOKENS.orchestratorBase });
    items.push({ key: "memory", n: 1, tokens: m ? m.memoryTokens : TOKENS.claudeMd });
  } else {
    items.push({ key: "subagentBase", n: 1, tokens: TOKENS.subagentBase });
  }
  items.push({ key: "skills", n: l.skills, tokens: m ? m.skillMetaTokens : l.skills * TOKENS.skillMetadata });
  const mcp = s.toolSearch
    ? l.mcpServers * TOKENS.mcpDeferredPerServer + (l.mcpServers > 0 ? TOKENS.toolSearchTool : 0)
    : l.mcpServers * TOKENS.mcpToolsPerServer * TOKENS.mcpToolSchema;
  items.push({ key: s.toolSearch ? "mcpDeferred" : "mcp", n: l.mcpServers, tokens: mcp });
  items.push({ key: "plugins", n: l.plugins, tokens: l.plugins * (m ? TOKENS.pluginManifest : TOKENS.plugin) });
  if (role === "orchestrator") {
    items.push({ key: "agents", n: l.agents, tokens: m ? m.agentTokens : l.agents * TOKENS.agentDescription });
    items.push({ key: "commands", n: l.commands, tokens: m ? m.commandTokens : l.commands * TOKENS.commandDescription });
  }
  items.push({ key: "mods", n: l.mods, tokens: 0 });
  return { total: items.reduce((a, b) => a + b.tokens, 0), items };
}

/** Number of tool definitions visible to the model each turn. */
export function visibleToolCount(l: Loadout, s: HarnessSettings): number {
  if (s.toolSearch) return TOKENS.builtInTools + (l.mcpServers > 0 ? 1 + Math.min(4, l.mcpServers) : 0);
  return TOKENS.builtInTools + l.mcpServers * TOKENS.mcpToolsPerServer;
}
