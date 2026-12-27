import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { CompanionError } from "./codex.mjs";

export const contract = JSON.parse(readFileSync(new URL("../../src/domain/citripio/providers/contract.json", import.meta.url), "utf8"));

export const DEFAULT_ORIGINS = ["http://localhost:5173", "http://localhost:5179", "https://agent-fsm-simulator.vercel.app"];
export const HOST = "127.0.0.1";
const MAX_BODY = 1_000_000;
const MAX_BAD_TOKENS = 20;

const STATUS = { cancelled: 499, timeout: 504, codex_missing: 503, codex_failed: 502, tool_blocked: 502 };

/** An origin is scheme + host + port, over https or on this computer. No wildcards. */
export function parseOrigin(raw) {
  const url = new URL(raw);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new Error(`Origin not allowed: ${raw}`);
  }
  return url.origin;
}

/**
 * HTTP on loopback with four fixed operations. A request must come from an allowed origin, name
 * this host (against DNS rebinding) and carry the token printed in the user's terminal.
 */
export function createCompanion({ runner, origins = DEFAULT_ORIGINS, token = randomBytes(24).toString("base64url"), ttlMs = 30 * 60_000, onClose = () => {} }) {
  const allowed = new Set(origins.map(parseOrigin));
  const expected = Buffer.from(`Bearer ${token}`);
  let active = null;
  let bad = 0;
  let timer;
  let closed = false;

  const close = (reason) => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    active?.abort();
    server.close();
    server.closeAllConnections();
    onClose(reason);
  };

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    const reply = (status, body) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const fail = (status, code, message = code) => reply(status, { error: { code, message } });
    const { port } = server.address() ?? {};
    if (![`${HOST}:${port}`, `localhost:${port}`].includes(req.headers.host)) return fail(403, "bad_host");
    if (!origin || !allowed.has(origin)) return fail(403, "bad_origin");
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "origin");
    if (req.method === "OPTIONS") {
      res.setHeader("access-control-allow-methods", "GET, POST");
      res.setHeader("access-control-allow-headers", "authorization, content-type");
      if (req.headers["access-control-request-private-network"]) res.setHeader("access-control-allow-private-network", "true");
      return reply(204);
    }
    const given = Buffer.from(req.headers.authorization ?? "");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      if (++bad >= MAX_BAD_TOKENS) res.once("finish", () => close("too many wrong tokens"));
      return fail(401, "bad_token");
    }

    const operation = `${req.method} ${req.url}`;
    if (operation === "POST /disconnect") {
      res.once("finish", () => close("disconnected from the page"));
      return reply(200, { ok: true });
    }
    const task = operation === "POST /analyze" ? contract.analysis : operation === "POST /compile" ? contract.compile : null;
    if (!task && operation !== "GET /health") return fail(404, "not_found");
    if (active) return fail(429, "busy", "Another operation is running");
    const run = (active = new AbortController());
    // Leaving the page or pressing Cancel closes the connection, which stops Codex.
    res.once("close", () => run.abort());
    try {
      if (!task) return reply(200, { ok: true, codex: await runner.status(run.signal) });
      const input = await readInput(req);
      reply(200, { text: await runner.run({ system: task.system, schema: task.schema, input }, run.signal) });
    } catch (e) {
      if (res.destroyed) return;
      const known = e instanceof CompanionError;
      fail(known ? (STATUS[e.code] ?? 400) : 500, known ? e.code : "internal", known ? e.message : "internal error");
    } finally {
      if (active === run) active = null;
    }
  });

  return {
    token, server, close,
    listen: (port) => new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, HOST, () => {
        timer = setTimeout(() => close("time is up"), ttlMs);
        resolve(server.address().port);
      });
    }),
  };
}

/** Only the text to analyze. Commands, folders, models or instructions are not accepted. */
async function readInput(req) {
  if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new CompanionError("bad_request", "send application/json");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    // Keeps reading without storing, so the client gets the answer instead of a broken pipe.
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  if (size > MAX_BODY) throw new CompanionError("bad_request", "the request is too large");
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new CompanionError("bad_request", "not valid JSON");
  }
  if (typeof body?.input !== "string" || !body.input.trim() || Object.keys(body).length !== 1) {
    throw new CompanionError("bad_request", 'expected { "input": string }');
  }
  return body.input;
}
