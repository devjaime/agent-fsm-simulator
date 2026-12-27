import { spawn as nodeSpawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

export class CompanionError extends Error {
  constructor(code, detail = "") {
    super(detail || code);
    this.code = code;
  }
}

/** Everything that would let the model act instead of answering. */
const DISABLED = [
  "shell_tool", "unified_exec", "apps", "plugins", "remote_plugin", "hooks", "multi_agent", "browser_use", "browser_use_external",
  "computer_use", "in_app_browser", "image_generation", "view_image", "goals", "memories", "tool_suggest", "skill_search", "shell_snapshot", "sleep_tool",
];
export const CODEX_ARGS = [
  "app-server", ...DISABLED.flatMap((f) => ["-c", `features.${f}=false`]), "-c", 'web_search="disabled"',
  // The user's own notifier is a program that Codex runs when a turn ends.
  "-c", "notify=[]",
  // Codex looks for AGENTS.md and .codex in the parent folders, and other users can write to a shared /tmp.
  "-c", "project_root_markers=[]", "-c", "project_doc_max_bytes=0",
  // The list of the user's skills, and the folder and shell of this computer, are of no use here.
  "-c", "skills.include_instructions=false", "-c", "include_environment_context=false",
];

/**
 * Codex errors reach the page, so keys and local paths are removed first. A path may contain spaces,
 * so nothing marks its end: the message is cut where the first one starts. Web addresses stay.
 */
const publicMessage = (text) => String(text ?? "")
  .replace(/\b(?:sk|sess|key)-[\w*-]{6,}|\beyJ[\w.-]{10,}|\bBearer\s+\S+/gi, "[removed]")
  .replace(/(?:\bfile:|~[\\/]|\b[a-z]:[\\/]|\\\\|(?<![\w/.])\/(?=[^\s/]))[\s\S]*$/i, "[path]")
  .slice(0, 200);

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** Names of the configured MCP servers. Without a readable answer they cannot be turned off, so nothing runs. */
function mcpServers(reply) {
  const servers = isObject(reply?.config) ? (reply.config.mcp_servers ?? {}) : null;
  if (!isObject(servers)) throw new CompanionError("codex_failed", "Codex did not report its configuration");
  return Object.keys(servers);
}

/** Only these items may appear in a turn. Anything else means a tool ran, and stops the turn. */
const HARMLESS = new Set(["userMessage", "agentMessage", "reasoning", "plan", "contextCompaction"]);

/** Codex reads its own login. The companion never opens, copies or returns it. */
const ENV = ["PATH", "HOME", "CODEX_HOME", "LANG", "LC_ALL", "TMPDIR", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "SystemRoot", "HTTPS_PROXY", "NO_PROXY"];

const GRACE_MS = 1_000;

/**
 * Ends Codex and whatever it started. The npm `codex` is a script that runs the real program, so the
 * whole process group is signalled, and killed if it is still there after a moment.
 */
function terminate(child) {
  const signal = (name) => {
    if (!child.pid || process.platform === "win32") return child.kill(name);
    try {
      return process.kill(-child.pid, name);
    } catch (e) {
      // macOS answers EPERM for a group whose processes are ending.
      return e.code === "EPERM";
    }
  };
  if (!signal("SIGTERM") || !child.pid) return;
  const started = Date.now();
  const poll = setInterval(() => {
    if (!signal(0)) return clearInterval(poll);
    if (Date.now() - started < GRACE_MS) return;
    clearInterval(poll);
    signal("SIGKILL");
  }, 50);
}

/**
 * One short-lived `codex app-server` per operation, spoken to over stdio (JSON-RPC lines).
 * The command and its arguments are fixed: nothing from a request reaches them.
 */
export function createCodexRunner({ spawn = nodeSpawn, timeoutMs = 180_000, command = "codex" } = {}) {
  async function session(work, signal) {
    const cwd = mkdtempSync(join(tmpdir(), "citripio-"));
    const env = Object.fromEntries(ENV.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));
    const child = spawn(command, CODEX_ARGS, { cwd, env, shell: false, detached: process.platform !== "win32", stdio: ["pipe", "pipe", "ignore"] });
    const pending = new Map();
    const listeners = new Set();
    let id = 0;
    let stop;
    const stopped = new Promise((_, reject) => (stop = reject));
    stopped.catch(() => {});
    const onAbort = () => stop(new CompanionError("cancelled"));
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
    const timer = setTimeout(() => stop(new CompanionError("timeout")), timeoutMs);
    child.on("error", (e) => stop(new CompanionError(e.code === "ENOENT" ? "codex_missing" : "codex_failed")));
    child.on("exit", () => stop(new CompanionError("codex_failed", "Codex stopped before answering")));
    child.stdin.on("error", () => {});
    const write = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
    createInterface({ input: child.stdout }).on("line", (line) => {
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        return;
      }
      if (m.method && m.id !== undefined) {
        // Approvals, permissions, tools, tokens: every request from the server is declined.
        write({ id: m.id, error: { code: -32601, message: "Not supported by this client" } });
        stop(new CompanionError("tool_blocked", "Codex tried to use a tool"));
      } else if (m.method) listeners.forEach((l) => l(m.method, m.params ?? {}));
      else if (pending.has(m.id)) {
        const { resolve, reject } = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) reject(new CompanionError("codex_failed", publicMessage(m.error.message)));
        else resolve(m.result);
      }
    });
    const call = (method, params) => Promise.race([stopped, new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      write({ id, method, params });
    })]);
    try {
      await call("initialize", { clientInfo: { name: "citripio_companion", title: "Citripio Companion", version: "1.0.0" } });
      write({ method: "initialized" });
      return await Promise.race([stopped, work({ call, stop, on: (l) => listeners.add(l), cwd })]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      terminate(child);
      rmSync(cwd, { recursive: true, force: true });
    }
  }

  return {
    /** Whether Codex is installed and signed in, and how. No email, plan or token leaves here. */
    status: (signal) => session(async ({ call }) => {
      const { account } = await call("account/read", { refreshToken: false });
      return { signedIn: Boolean(account), auth: account?.type === "chatgpt" ? "subscription" : account ? "api-key" : null };
    }, signal),

    run: ({ system, input, schema }, signal) => session(async ({ call, on, stop, cwd }) => {
      let text = "";
      const finished = new Promise((resolve, reject) => {
        on((method, params) => {
          const type = params.item?.type;
          // MCP servers are turned off below. If one starts anyway, stop before the model can call it.
          if (method.startsWith("mcpServer/")) return stop(new CompanionError("tool_blocked", "An MCP server started"));
          if ((method === "item/started" || method === "item/completed") && !HARMLESS.has(type)) return stop(new CompanionError("tool_blocked", "Codex tried to use a tool"));
          if (method === "item/completed" && type === "agentMessage") text = params.item.text;
          if (method === "turn/completed") {
            if (params.turn?.status === "completed") resolve();
            else reject(new CompanionError("codex_failed", publicMessage(params.turn?.error?.message ?? params.turn?.status)));
          }
        });
      });
      finished.catch(() => {});
      // Codex loads the MCP servers of the user's config.toml, and a call runs before it can be stopped.
      const servers = mcpServers(await call("config/read", { includeLayers: false }));
      const { thread } = await call("thread/start", {
        config: { mcp_servers: Object.fromEntries(servers.map((name) => [name, { enabled: false }])) },
        cwd, sandbox: "read-only", approvalPolicy: "never", ephemeral: true, baseInstructions: system,
        developerInstructions: "Answer with the requested JSON only. Never use tools.",
      });
      await call("turn/start", { threadId: thread.id, input: [{ type: "text", text: input }], outputSchema: schema });
      await finished;
      if (!text.trim()) throw new CompanionError("codex_failed", "empty answer");
      return text;
    }, signal),
  };
}
