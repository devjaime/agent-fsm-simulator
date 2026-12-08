import { describe, expect, it } from "vitest";
import { defaultLoadout, defaultSettings, startupTokens } from "./catalog";
import { loadoutFromScan, parseProfile, PROFILE_SCHEMA } from "./harness";

const profile = {
  schema: PROFILE_SCHEMA,
  generatedAt: "2026-12-07T00:00:00Z",
  host: "test",
  harnesses: [
    {
      harness: "claude-code",
      label: "Claude Code",
      found: true,
      memory: [{ name: "CLAUDE.md", tokens: 12_000 }],
      skills: [{ name: "a", tokens: 90 }, { name: "b", tokens: 110 }],
      agents: [{ name: "reviewer", tokens: 300 }],
      commands: [],
      plugins: ["p1"],
      mcpServers: ["fs", "git", "web"],
      hooks: { PreToolUse: 1, Stop: 2 },
    },
  ],
};

describe("harness profile import", () => {
  it("rejects a file with another schema or a broken list", () => {
    expect(() => parseProfile({ ...profile, schema: "other" })).toThrow(/schema/);
    const broken = structuredClone(profile);
    (broken.harnesses[0].skills as unknown[]).push({ name: 1 });
    expect(() => parseProfile(broken)).toThrow(/skills/);
    const unknown = structuredClone(profile);
    unknown.harnesses[0].harness = "evil<script>";
    expect(() => parseProfile(unknown)).toThrow(/harness/);
  });

  it("maps counts, the PreToolUse hook and measured sizes into a loadout", () => {
    const scan = parseProfile(profile).harnesses[0];
    const l = loadoutFromScan(scan, defaultLoadout());
    expect(l).toMatchObject({ skills: 2, agents: 1, commands: 0, plugins: 1, mcpServers: 3 });
    expect(l.hooks.safetyGuard).toBe(true);
    expect(l.measured).toMatchObject({ harness: "Claude Code", memoryTokens: 12_000, skillMetaTokens: 200, agentTokens: 300 });
  });

  it("uses measured sizes for the startup context instead of averages", () => {
    const scan = parseProfile(profile).harnesses[0];
    const l = loadoutFromScan(scan, defaultLoadout());
    const items = startupTokens(l, defaultSettings(), "orchestrator").items;
    expect(items.find((i) => i.key === "memory")?.tokens).toBe(12_000);
    expect(items.find((i) => i.key === "skills")?.tokens).toBe(200);
  });
});
