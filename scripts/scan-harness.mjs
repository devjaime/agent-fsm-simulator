#!/usr/bin/env node
/**
 * Scans local agent harness configuration (Claude Code, OpenCode, Codex) and writes a
 * harness profile the simulator can import.
 *
 * Privacy: the output holds component NAMES, COUNTS and estimated TOKEN SIZES only.
 * It never copies file contents, absolute paths, env values, commands, URLs or secrets.
 *
 * Usage: node scripts/scan-harness.mjs [--project <dir>] [--home <dir>] [--out <file>] [--stdout]
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const SCHEMA = "agent-fsm.harness-profile/v1";
const CHARS_PER_TOKEN = 4;

function args(argv) {
  const o = { project: process.cwd(), home: homedir(), out: "harness-profile.json", stdout: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--project") o.project = resolve(argv[++i]);
    else if (a === "--home") o.home = resolve(argv[++i]);
    else if (a === "--out") o.out = argv[++i];
    else if (a === "--stdout") o.stdout = true;
    else if (a === "--help" || a === "-h") {
      console.log("Usage: npm run scan -- [--project <dir>] [--home <dir>] [--out <file>] [--stdout]");
      process.exit(0);
    }
  }
  return o;
}

// ------------------------------------------------------------------ fs helpers

const read = (p) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return null;
  }
};
const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const list = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
const tokens = (text) => Math.ceil((text ?? "").length / CHARS_PER_TOKEN);

function readJson(p) {
  const raw = read(p);
  if (raw === null) return null;
  try {
    return JSON.parse(stripJsonComments(raw));
  } catch {
    return null;
  }
}

/** JSONC → JSON: removes // and /* *\/ comments outside strings, and trailing commas. */
function stripJsonComments(src) {
  let out = "";
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const n = src[i + 1];
    if (inStr) {
      out += c;
      if (c === "\\") out += src[++i] ?? "";
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && n === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i++;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

/** The YAML frontmatter block of a markdown file: the part harnesses load as metadata. */
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text ?? "");
  return m ? m[1] : null;
}

/** Metadata tokens for an agent/command/skill file: frontmatter, else its first line. */
function metaTokens(text) {
  const fm = frontmatter(text);
  if (fm) return tokens(fm);
  const first = (text ?? "").split("\n").find((l) => l.trim()) ?? "";
  return tokens(first);
}

function memoryFile(path, label) {
  const text = read(path);
  return text === null ? null : { name: label, tokens: tokens(text) };
}

/** skills/<name>/SKILL.md */
function scanSkills(dir, prefix = "") {
  return list(dir)
    .filter((d) => isDir(join(dir, d)))
    .map((d) => ({ d, text: read(join(dir, d, "SKILL.md")) }))
    .filter((x) => x.text !== null)
    .map((x) => ({ name: prefix + x.d, tokens: metaTokens(x.text) }));
}

/** *.md files (recursively, for namespaced command folders). */
function scanMarkdown(dir, prefix = "", depth = 0) {
  if (depth > 3) return [];
  const outList = [];
  for (const f of list(dir)) {
    const p = join(dir, f);
    if (isDir(p)) outList.push(...scanMarkdown(p, `${prefix}${f}:`, depth + 1));
    else if (f.endsWith(".md")) outList.push({ name: prefix + f.replace(/\.md$/, ""), tokens: metaTokens(read(p)) });
  }
  return outList;
}

function addHooks(target, hooksObj) {
  if (!hooksObj || typeof hooksObj !== "object") return;
  for (const [event, entries] of Object.entries(hooksObj)) {
    if (!Array.isArray(entries)) continue;
    let n = 0;
    for (const e of entries) n += Array.isArray(e?.hooks) ? e.hooks.length : 1;
    if (n > 0) target[event] = (target[event] ?? 0) + n;
  }
}

const uniqBy = (xs, key) => {
  const seen = new Set();
  return xs.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
const uniqNamed = (xs) => uniqBy(xs, (x) => x.name);
const uniq = (xs) => [...new Set(xs)];

function empty(harness, label) {
  return { harness, label, found: false, memory: [], skills: [], agents: [], commands: [], plugins: [], mcpServers: [], hooks: {} };
}

// ------------------------------------------------------------------ Claude Code

function scanClaude(home, project) {
  const r = empty("claude-code", "Claude Code");
  const cdir = join(home, ".claude");
  const userCfg = readJson(join(home, ".claude.json"));
  r.found = isDir(cdir) || userCfg !== null;
  if (!r.found) return r;

  r.memory = [
    memoryFile(join(cdir, "CLAUDE.md"), "~/.claude/CLAUDE.md"),
    memoryFile(join(project, "CLAUDE.md"), "project CLAUDE.md"),
    memoryFile(join(project, ".claude", "CLAUDE.md"), "project .claude/CLAUDE.md"),
    memoryFile(join(project, "CLAUDE.local.md"), "project CLAUDE.local.md"),
  ].filter(Boolean);

  r.skills.push(...scanSkills(join(cdir, "skills")), ...scanSkills(join(project, ".claude", "skills")));
  r.agents.push(...scanMarkdown(join(cdir, "agents")), ...scanMarkdown(join(project, ".claude", "agents")));
  r.commands.push(...scanMarkdown(join(cdir, "commands")), ...scanMarkdown(join(project, ".claude", "commands")));

  const settingsFiles = [join(cdir, "settings.json"), join(project, ".claude", "settings.json"), join(project, ".claude", "settings.local.json")];
  const enabled = new Set();
  for (const f of settingsFiles) {
    const s = readJson(f);
    if (!s) continue;
    addHooks(r.hooks, s.hooks);
    for (const [k, v] of Object.entries(s.enabledPlugins ?? {})) if (v) enabled.add(k);
    else enabled.delete(k);
  }

  // MCP: user scope, per-project scope in ~/.claude.json, and project .mcp.json
  const mcp = Object.keys(userCfg?.mcpServers ?? {});
  const proj = userCfg?.projects?.[project];
  mcp.push(...Object.keys(proj?.mcpServers ?? {}));
  mcp.push(...Object.keys(readJson(join(project, ".mcp.json"))?.mcpServers ?? {}));

  // Enabled plugins: their skills, agents, commands, hooks and MCP servers
  const installed = readJson(join(cdir, "plugins", "installed_plugins.json"));
  const installs = installed?.plugins ?? installed ?? {};
  for (const key of enabled) {
    const short = key.split("@")[0];
    r.plugins.push(short);
    const entry = installs[key];
    const path = Array.isArray(entry) ? entry[0]?.installPath : entry?.installPath;
    if (!path || !isDir(path)) continue;
    r.skills.push(...scanSkills(join(path, "skills"), `${short}:`));
    r.agents.push(...scanMarkdown(join(path, "agents"), `${short}:`));
    r.commands.push(...scanMarkdown(join(path, "commands"), `${short}:`));
    addHooks(r.hooks, readJson(join(path, "hooks", "hooks.json"))?.hooks);
    const pm = readJson(join(path, ".mcp.json"));
    mcp.push(...Object.keys(pm?.mcpServers ?? pm ?? {}).map((n) => `${short}:${n}`));
  }
  r.mcpServers = uniq(mcp);
  r.skills = uniqNamed(r.skills);
  r.agents = uniqNamed(r.agents);
  r.commands = uniqNamed(r.commands);
  return r;
}

// ------------------------------------------------------------------ OpenCode

function scanOpenCode(home, project) {
  const r = empty("opencode", "OpenCode");
  const dir = join(home, ".config", "opencode");
  const cfgs = [join(dir, "opencode.json"), join(dir, "opencode.jsonc"), join(project, "opencode.json"), join(project, "opencode.jsonc")]
    .map(readJson)
    .filter(Boolean);
  r.found = isDir(dir) || cfgs.length > 0;
  if (!r.found) return r;

  r.memory = [memoryFile(join(dir, "AGENTS.md"), "~/.config/opencode/AGENTS.md"), memoryFile(join(project, "AGENTS.md"), "project AGENTS.md")].filter(Boolean);
  for (const d of [dir, join(project, ".opencode")]) {
    r.skills.push(...scanSkills(join(d, "skill")), ...scanSkills(join(d, "skills")));
    r.agents.push(...scanMarkdown(join(d, "agent")), ...scanMarkdown(join(d, "agents")));
    r.commands.push(...scanMarkdown(join(d, "command")), ...scanMarkdown(join(d, "commands")));
  }
  for (const c of cfgs) {
    r.mcpServers.push(...Object.entries(c.mcp ?? {}).filter(([, v]) => v?.enabled !== false).map(([k]) => k));
    for (const [k, v] of Object.entries(c.agent ?? {})) r.agents.push({ name: k, tokens: tokens(String(v?.description ?? "")) + 20 });
    for (const [k, v] of Object.entries(c.command ?? {})) r.commands.push({ name: k, tokens: tokens(String(v?.description ?? "")) + 10 });
    if (Array.isArray(c.plugin)) r.plugins.push(...c.plugin.map((p) => basename(String(p)).replace(/@.*$/, "")));
  }
  r.mcpServers = uniq(r.mcpServers);
  r.plugins = uniq(r.plugins);
  r.skills = uniqNamed(r.skills);
  r.agents = uniqNamed(r.agents);
  r.commands = uniqNamed(r.commands);
  return r;
}

// ------------------------------------------------------------------ Codex

function scanCodex(home, project) {
  const r = empty("codex", "Codex CLI");
  const dir = join(home, ".codex");
  const toml = read(join(dir, "config.toml"));
  r.found = isDir(dir) || toml !== null;
  if (!r.found) return r;

  r.memory = [memoryFile(join(dir, "AGENTS.md"), "~/.codex/AGENTS.md"), memoryFile(join(project, "AGENTS.md"), "project AGENTS.md")].filter(Boolean);
  r.skills.push(...scanSkills(join(dir, "skills")), ...scanSkills(join(project, ".codex", "skills")));
  r.commands.push(...scanMarkdown(join(dir, "prompts")));
  if (toml) {
    for (const m of toml.matchAll(/^\s*\[mcp_servers\.("?)([^\]"]+)\1\]\s*$/gm)) r.mcpServers.push(m[2]);
    if (/^\s*notify\s*=/m.test(toml)) r.hooks.notify = 1;
  }
  r.mcpServers = uniq(r.mcpServers);
  r.skills = uniqNamed(r.skills);
  return r;
}

// ------------------------------------------------------------------ main

export function scan({ home, project }) {
  return {
    schema: SCHEMA,
    generatedAt: new Date().toISOString(),
    host: "this computer",
    harnesses: [scanClaude(home, project), scanOpenCode(home, project), scanCodex(home, project)],
  };
}

function summary(p) {
  const lines = [];
  for (const h of p.harnesses) {
    if (!h.found) {
      lines.push(`- ${h.label}: not found`);
      continue;
    }
    const mem = h.memory.reduce((a, b) => a + b.tokens, 0);
    const skillTok = h.skills.reduce((a, b) => a + b.tokens, 0);
    const hookCount = Object.values(h.hooks).reduce((a, b) => a + b, 0);
    lines.push(
      `- ${h.label}: ${h.skills.length} skills (~${skillTok} tok metadata), ${h.mcpServers.length} MCP servers, ` +
        `${h.plugins.length} plugins, ${h.agents.length} agents, ${h.commands.length} commands, ${hookCount} hooks, memory ~${mem} tok`,
    );
  }
  return lines.join("\n");
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const o = args(process.argv);
  const profile = scan(o);
  const json = JSON.stringify(profile, null, 2);
  if (o.stdout) {
    process.stdout.write(json + "\n");
  } else {
    const out = resolve(o.out);
    if (!isDir(dirname(out))) throw new Error(`Output folder does not exist: ${dirname(out)}`);
    writeFileSync(out, json + "\n");
    console.log(`Harness profile written to ${basename(out)}\n${summary(profile)}\n\nOpen the simulator → "Import my harness" → choose this file.`);
  }
}

