import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { scan } from "./scan-harness.mjs";

const root = mkdtempSync(join(tmpdir(), "agent-fsm-scan-"));
const home = join(root, "home");
const project = join(root, "project");
const w = (p, text) => {
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, text);
};

// Claude Code fixture
w(join(home, ".claude", "CLAUDE.md"), "x".repeat(4000));
w(join(home, ".claude", "skills", "pdf", "SKILL.md"), "---\nname: pdf\ndescription: Work with PDF files\n---\nBody that should not count");
w(join(home, ".claude", "agents", "reviewer.md"), "---\nname: reviewer\ndescription: Reviews code\n---\nprompt");
w(join(home, ".claude", "commands", "git", "ship.md"), "Ship the branch\nmore");
w(join(home, ".claude", "settings.json"), JSON.stringify({
  hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "SECRET_CMD" }] }], Stop: [{ hooks: [{}, {}] }] },
  enabledPlugins: { "tools@market": true, "off@market": false },
}));
w(join(home, ".claude.json"), JSON.stringify({ mcpServers: { github: { env: { TOKEN: "SECRET_TOKEN" } } }, projects: { [project]: { mcpServers: { db: {} } } } }));
const pluginPath = join(home, ".claude", "plugins", "cache", "tools");
w(join(home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "tools@market": [{ installPath: pluginPath }] } }));
w(join(pluginPath, "skills", "lint", "SKILL.md"), "---\nname: lint\ndescription: Lint\n---\n");
w(join(pluginPath, ".mcp.json"), JSON.stringify({ mcpServers: { browser: {} } }));
w(join(project, ".mcp.json"), JSON.stringify({ mcpServers: { local: {} } }));
// OpenCode fixture (JSONC with comments)
w(join(home, ".config", "opencode", "opencode.jsonc"), '{\n // comment\n "mcp": { "a": {}, "b": { "enabled": false } },\n "plugin": ["opencode-foo@1.0"],\n}');
w(join(project, "AGENTS.md"), "y".repeat(800));
// Codex fixture
w(join(home, ".codex", "config.toml"), 'model = "x"\n[mcp_servers.search]\ncommand = "SECRET"\n[mcp_servers."docs-server"]\nnotify = ["say"]\n');

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("scan-harness", () => {
  const p = scan({ home, project });
  const [claude, opencode, codex] = p.harnesses;

  it("reads Claude Code skills, agents, commands, plugins, MCP and hooks", () => {
    expect(claude.found).toBe(true);
    expect(claude.memory.find((m) => m.name === "~/.claude/CLAUDE.md")?.tokens).toBe(1000);
    expect(claude.skills.map((s) => s.name).sort()).toEqual(["pdf", "tools:lint"]);
    expect(claude.agents.map((a) => a.name)).toEqual(["reviewer"]);
    expect(claude.commands.map((c) => c.name)).toEqual(["git:ship"]);
    expect(claude.plugins).toEqual(["tools"]);
    expect(claude.mcpServers.sort()).toEqual(["db", "github", "local", "tools:browser"]);
    expect(claude.hooks).toEqual({ PreToolUse: 1, Stop: 2 });
  });

  it("counts only frontmatter as skill metadata", () => {
    const pdf = claude.skills.find((s) => s.name === "pdf");
    expect(pdf.tokens).toBe(Math.ceil("name: pdf\ndescription: Work with PDF files".length / 4));
  });

  it("reads OpenCode JSONC and Codex TOML", () => {
    expect(opencode.found).toBe(true);
    expect(opencode.mcpServers).toEqual(["a"]);
    expect(opencode.plugins).toEqual(["opencode-foo"]);
    expect(opencode.memory.map((m) => m.name)).toEqual(["project AGENTS.md"]);
    expect(codex.mcpServers).toEqual(["search", "docs-server"]);
  });

  it("never copies secrets, commands or absolute paths", () => {
    const json = JSON.stringify(p);
    expect(json).not.toContain("SECRET");
    expect(json).not.toContain(root);
  });
});
