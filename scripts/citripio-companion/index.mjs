#!/usr/bin/env node
import { createCodexRunner } from "./codex.mjs";
import { createCompanion, DEFAULT_ORIGINS, HOST, parseOrigin } from "./server.mjs";

const HELP = `Citripio Companion: lets Citripio Lab use the Codex you signed in to on this computer.

Usage: npm run companion -- [--port 4517] [--origin https://your-site.example] [--minutes 30]

It listens on ${HOST} only. It stops when the time is up, on Ctrl+C, or from the page.`;

const args = process.argv.slice(2);
const options = { port: 4517, minutes: 30, origins: [...DEFAULT_ORIGINS] };
try {
  for (let i = 0; i < args.length; i++) {
    const value = () => args[++i] ?? "";
    if (args[i] === "--help" || args[i] === "-h") {
      console.log(HELP);
      process.exit(0);
    } else if (args[i] === "--port") options.port = Number(value());
    else if (args[i] === "--minutes") options.minutes = Number(value());
    else if (args[i] === "--origin") options.origins.push(parseOrigin(value()));
    else throw new Error(`Unknown option: ${args[i]}`);
  }
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) throw new Error("--port must be between 1024 and 65535");
  if (!(options.minutes >= 1 && options.minutes <= 240)) throw new Error("--minutes must be between 1 and 240");
} catch (e) {
  console.error(`${e.message}\n\n${HELP}`);
  process.exit(1);
}

const companion = createCompanion({
  runner: createCodexRunner(), origins: options.origins, ttlMs: options.minutes * 60_000,
  onClose: (reason) => console.log(`Stopped: ${reason}.`),
});
// SIGHUP: the terminal window was closed.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => companion.close("you ended it"));

try {
  const port = await companion.listen(options.port);
  console.log(`Citripio Companion is listening on http://${HOST}:${port} for ${options.minutes} minutes.
Allowed pages: ${options.origins.join(", ")}

In Citripio Lab open "Connect your AI", choose Codex App Server and paste this temporary token:

  ${companion.token}

Each analysis counts against the limits of your own Codex account. Press Ctrl+C to disconnect.`);
} catch (e) {
  console.error(e.code === "EADDRINUSE" ? `Port ${options.port} is busy. Try --port ${options.port + 1}.` : e.message);
  process.exit(1);
}
