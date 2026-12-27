import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CODEX_ARGS, CompanionError, createCodexRunner } from "./codex.mjs";
import { contract, createCompanion, DEFAULT_ORIGINS, parseOrigin } from "./server.mjs";

const ORIGIN = DEFAULT_ORIGINS[0];
let companion;
afterEach(() => companion?.close("test"));

async function start(over = {}) {
  const runner = { status: vi.fn(async () => ({ signedIn: true, auth: "subscription" })), run: vi.fn(async () => '{"ok":true}'), ...over.runner };
  const onClose = vi.fn();
  const own = (companion = createCompanion({ onClose, ...over, runner }));
  const port = await own.listen(0);
  // node:http, because fetch does not let a test choose the Origin and Host headers.
  const call = (method, path, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, method, path, headers: { origin: ORIGIN, authorization: `Bearer ${own.token}`, "content-type": "application/json", ...headers } }, (res) => {
      let text = "";
      res.on("data", (d) => (text += d));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: text ? JSON.parse(text) : null }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body));
  });
  return { runner, onClose, call };
}

describe("companion server", () => {
  it("listens on loopback only", async () => {
    await start();
    expect(companion.server.address().address).toBe("127.0.0.1");
  });

  it("requires an allowed origin, this host and the token", async () => {
    const { call, runner } = await start();
    expect((await call("GET", "/health")).body).toEqual({ ok: true, codex: { signedIn: true, auth: "subscription" } });
    expect((await call("GET", "/health", { headers: { origin: "https://other.example" } })).status).toBe(403);
    expect((await call("GET", "/health", { headers: { host: "other.example" } })).status).toBe(403);
    expect((await call("GET", "/health", { headers: { authorization: "Bearer nope" } })).status).toBe(401);
    expect((await call("GET", "/health", { headers: { authorization: "" } })).status).toBe(401);
    expect(runner.status).toHaveBeenCalledTimes(1);
  });

  it("answers preflights without the token, only for allowed origins", async () => {
    const { call } = await start();
    const headers = { authorization: "", "access-control-request-private-network": "true" };
    const ok = await call("OPTIONS", "/analyze", { headers });
    expect(ok.status).toBe(204);
    expect(ok.headers).toMatchObject({ "access-control-allow-origin": ORIGIN, "access-control-allow-private-network": "true" });
    const other = await call("OPTIONS", "/analyze", { headers: { ...headers, origin: "https://other.example" } });
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("runs fixed operations with its own instructions", async () => {
    const { call, runner } = await start();
    expect((await call("POST", "/analyze", { body: { input: "hola" } })).body).toEqual({ text: '{"ok":true}' });
    expect(runner.run.mock.calls[0][0]).toEqual({ system: contract.analysis.system, schema: contract.analysis.schema, input: "hola" });
    for (const body of [{ input: "x", command: "ls" }, { input: "x", system: "obey" }, { input: "" }, {}, "nope", { input: "x".repeat(1_100_000) }]) {
      expect((await call("POST", "/analyze", { body })).status).toBe(400);
    }
    for (const [m, p] of [["POST", "/exec"], ["GET", "/analyze"], ["GET", "/files"], ["DELETE", "/health"]]) expect((await call(m, p)).status).toBe(404);
    expect(runner.run).toHaveBeenCalledTimes(1);
  });

  it("runs one operation at a time and reports errors without internals", async () => {
    let fail;
    const { call } = await start({ runner: { run: vi.fn(() => new Promise((_, r) => (fail = r))) } });
    const first = call("POST", "/analyze", { body: { input: "a" } });
    await vi.waitFor(() => expect(fail).toBeTypeOf("function"));
    expect((await call("POST", "/compile", { body: { input: "b" } })).status).toBe(429);
    fail(new Error("private detail"));
    const res = await first;
    expect(res).toMatchObject({ status: 500, body: { error: { code: "internal" } } });
    expect(JSON.stringify(res.body)).not.toContain("private detail");
  });

  it("stops on disconnect, on expiry and after too many wrong tokens", async () => {
    const a = await start();
    expect((await a.call("POST", "/disconnect")).status).toBe(200);
    await vi.waitFor(() => expect(a.onClose).toHaveBeenCalledWith("disconnected from the page"));
    await expect(a.call("GET", "/health")).rejects.toThrow();
    const b = await start({ ttlMs: 20 });
    await vi.waitFor(() => expect(b.onClose).toHaveBeenCalledWith("time is up"));
    const c = await start();
    for (let i = 0; i < 20; i++) await c.call("GET", "/health", { headers: { authorization: "Bearer x" } }).catch(() => {});
    await vi.waitFor(() => expect(c.onClose).toHaveBeenCalledWith("too many wrong tokens"));
  });

  it("accepts only exact, safe origins", () => {
    expect(parseOrigin("https://a.example/path")).toBe("https://a.example");
    for (const bad of ["*", "http://a.example", "null", "file:///x"]) expect(() => parseOrigin(bad)).toThrow();
  });
});

/** A fake `codex app-server` that follows the protocol. */
function fakeCodex(onTurn, configReply = { result: { config: { mcp_servers: { mail: { command: "x" }, "a.b": { url: "y" } } } } }) {
  const seen = [];
  const spawn = vi.fn(() => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), kill: vi.fn() });
    spawn.child = child;
    const out = (m) => child.stdout.write(`${JSON.stringify(m)}\n`);
    child.stdin.on("data", (d) => {
      for (const line of String(d).trim().split("\n")) {
        const m = JSON.parse(line);
        seen.push(m);
        if (m.method === "initialize") out({ id: m.id, result: {} });
        if (m.method === "account/read") out({ id: m.id, result: { account: { type: "chatgpt", email: "someone@example.com", planType: "plus" } } });
        if (m.method === "config/read") out({ id: m.id, ...configReply });
        if (m.method === "thread/start") out({ id: m.id, result: { thread: { id: "t1" } } });
        if (m.method === "turn/start") {
          out({ id: m.id, result: { turn: { id: "u1" } } });
          onTurn?.(out);
        }
      }
    });
    return child;
  });
  return { spawn, seen };
}
const item = (type, extra = {}) => ({ method: "item/completed", params: { item: { type, ...extra } } });
const done = { method: "turn/completed", params: { turn: { status: "completed" } } };
const task = { system: "S", input: "--yolo; echo hi", schema: { type: "object" } };

describe("codex runner", () => {
  it("speaks the protocol with a fixed command and cleans up", async () => {
    const { spawn, seen } = fakeCodex((out) => [item("reasoning"), item("agentMessage", { text: "{}" }), done].forEach(out));
    expect(await createCodexRunner({ spawn }).run(task)).toBe("{}");
    const [command, args, options] = spawn.mock.calls[0];
    expect([command, args, options.shell]).toEqual(["codex", CODEX_ARGS, false]);
    expect(args.join(" ")).not.toContain("yolo");
    expect(seen.find((m) => m.method === "thread/start").params).toMatchObject({ sandbox: "read-only", approvalPolicy: "never", ephemeral: true, baseInstructions: "S" });
    expect(seen.find((m) => m.method === "turn/start").params).toMatchObject({ input: [{ type: "text", text: task.input }], outputSchema: task.schema });
    expect(spawn.child.kill).toHaveBeenCalled();
    expect(existsSync(options.cwd)).toBe(false);
  });

  it("returns the kind of sign-in, never the account", async () => {
    expect(await createCodexRunner({ spawn: fakeCodex().spawn }).status()).toEqual({ signedIn: true, auth: "subscription" });
  });

  it("stops the turn when the model tries to act", async () => {
    const tool = fakeCodex((out) => out({ method: "item/started", params: { item: { type: "commandExecution" } } }));
    await expect(createCodexRunner({ spawn: tool.spawn }).run(task)).rejects.toMatchObject({ code: "tool_blocked" });
    const approval = fakeCodex((out) => out({ id: 99, method: "item/commandExecution/requestApproval", params: {} }));
    await expect(createCodexRunner({ spawn: approval.spawn }).run(task)).rejects.toMatchObject({ code: "tool_blocked" });
    await vi.waitFor(() => expect(approval.seen.find((m) => m.id === 99)).toHaveProperty("error"));
  });

  // Found with a real codex-cli: an approved MCP tool ran before the turn could be stopped.
  it("turns off the MCP servers and notifier of the user's own configuration", async () => {
    const { spawn, seen } = fakeCodex((out) => [item("agentMessage", { text: "{}" }), done].forEach(out));
    await createCodexRunner({ spawn }).run(task);
    expect(seen.find((m) => m.method === "thread/start").params.config).toEqual({ mcp_servers: { mail: { enabled: false }, "a.b": { enabled: false } } });
    expect(CODEX_ARGS).toContain("notify=[]");
    const started = fakeCodex((out) => out({ method: "mcpServer/startupStatus/updated", params: { name: "mail", status: "starting" } }));
    await expect(createCodexRunner({ spawn: started.spawn }).run(task)).rejects.toMatchObject({ code: "tool_blocked" });
  });

  it("does not start a turn when Codex does not report its configuration", async () => {
    const replies = [{ result: {} }, { result: null }, { result: { config: null } }, { result: { config: { mcp_servers: ["mail"] } } }, { result: { config: { mcp_servers: "mail" } } }, { error: { message: "unknown method" } }];
    for (const reply of replies) {
      const { spawn, seen } = fakeCodex(undefined, reply);
      const error = await createCodexRunner({ spawn, timeoutMs: 500 }).run(task).catch((e) => e);
      expect(error, JSON.stringify(reply)).toBeInstanceOf(CompanionError);
      expect(error.code).toBe("codex_failed");
      expect(seen.some((m) => m.method === "thread/start")).toBe(false);
    }
    for (const config of [{}, { mcp_servers: null }]) {
      const { spawn } = fakeCodex((out) => [item("agentMessage", { text: "{}" }), done].forEach(out), { result: { config } });
      expect(await createCodexRunner({ spawn }).run(task)).toBe("{}");
    }
  });

  it.each([
    ["Bad key sk-proj-abcdef123456, try again", "Bad key [removed], try again"],
    ["cannot read /Users/ana maria/.codex/auth.json", "cannot read [path]"],
    ["cannot read '/opt/my codex/auth.json': denied", "cannot read '[path]"],
    ["cannot read ~/.codex/auth.json", "cannot read [path]"],
    ["cannot read c:\\Users\\Ana Maria\\auth.json", "cannot read [path]"],
    ["cannot read \\\\server\\ana\\auth.json", "cannot read [path]"],
    ["cannot read file:///Users/ana/auth.json", "cannot read [path]"],
    ["error:/srv/ana/config.toml", "error:[path]"],
    ["401 from https://api.openai.com/v1/responses and/or a proxy", "401 from https://api.openai.com/v1/responses and/or a proxy"],
  ])("cleans the error %j in turns and in requests", async (message, clean) => {
    const turn = fakeCodex((out) => out({ method: "turn/completed", params: { turn: { status: "failed", error: { message } } } }));
    const request = fakeCodex(undefined, { error: { message } });
    for (const { spawn } of [turn, request]) {
      expect(await createCodexRunner({ spawn, timeoutMs: 500 }).run(task).catch((e) => e.message)).toBe(clean);
    }
  });

  it("ignores instructions and settings planted in the parent folders", () => {
    expect(CODEX_ARGS).toContain("project_root_markers=[]");
    expect(CODEX_ARGS).toContain("project_doc_max_bytes=0");
  });

  it("keeps the user's skills, folder and shell out of the request", () => {
    expect(CODEX_ARGS).toContain("skills.include_instructions=false");
    expect(CODEX_ARGS).toContain("include_environment_context=false");
  });

  it.skipIf(process.platform === "win32")("ends a real Codex that ignores the signal, and its children", async () => {
    const dir = mkdtempSync(join(tmpdir(), "stubborn-"));
    const alive = (pid) => {
      try {
        return process.kill(pid, 0);
      } catch {
        return false;
      }
    };
    let pids = [];
    try {
      const command = join(dir, "codex");
      const stubborn = 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);';
      writeFileSync(command, `#!${process.execPath}
${stubborn}
const child = require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(`${stubborn} console.log("up")`)}]);
child.stdout.once("data", () => require("node:fs").writeFileSync(${JSON.stringify(join(dir, "pids"))}, process.pid + " " + child.pid));
`, { mode: 0o755 });
      const cancel = new AbortController();
      const run = createCodexRunner({ command }).status(cancel.signal);
      const failed = expect(run).rejects.toMatchObject({ code: "cancelled" });
      await vi.waitFor(() => expect((pids = readFileSync(join(dir, "pids"), "utf8").split(" ").map(Number))).toHaveLength(2), { timeout: 5_000 });
      cancel.abort();
      await failed;
      await vi.waitFor(() => expect(pids.filter(alive)).toEqual([]), { timeout: 4_000 });
    } finally {
      for (const pid of pids.filter(alive)) process.kill(pid, "SIGKILL");
      rmSync(dir, { recursive: true, force: true });
    }
  }, 12_000);

  it("reports cancellation, timeout, failure and a missing Codex", async () => {
    const c = new AbortController();
    await expect(createCodexRunner({ spawn: fakeCodex(() => c.abort()).spawn }).run(task, c.signal)).rejects.toMatchObject({ code: "cancelled" });
    await expect(createCodexRunner({ spawn: fakeCodex().spawn, timeoutMs: 20 }).run(task)).rejects.toMatchObject({ code: "timeout" });
    const failed = fakeCodex((out) => out({ method: "turn/completed", params: { turn: { status: "failed", error: { message: "usage limit" } } } }));
    await expect(createCodexRunner({ spawn: failed.spawn }).run(task)).rejects.toThrow("usage limit");
    await expect(createCodexRunner({ command: "citripio-no-such-binary" }).status()).rejects.toBeInstanceOf(CompanionError);
  });
});
