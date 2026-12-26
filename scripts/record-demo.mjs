#!/usr/bin/env node
// Records the feature tour (docs/demo.mp4, including the swarm and Orca modes) and the fleet
// screenshot (docs/screenshot-fleet.png).
//
//   npm run record                                  # Spanish tour against the live site
//   npm run record -- --lang en                     # English UI and captions
//   npm run record -- --url http://localhost:5173   # against a local dev server
//
// Options: --url <url>, --out <dir> (default: docs), --lang <es|en> (default: es),
// --channel <chrome|msedge|chromium>.
// Uses the installed Google Chrome by default, so no browser download is needed;
// pass --channel chromium after `npx playwright install chromium` to use Playwright's build.
// Needs ffmpeg on PATH to convert the recording to MP4; without it the WebM is kept.

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";

const { values: opts } = parseArgs({
  options: {
    url: { type: "string", default: "https://agent-fsm-simulator.vercel.app/" },
    out: { type: "string", default: "docs" },
    lang: { type: "string", default: "es" },
    channel: { type: "string", default: "chrome" },
  },
});
if (opts.lang !== "es" && opts.lang !== "en") throw new Error(`--lang must be es or en, got ${opts.lang}`);
const LANG = opts.lang;
const OUT = resolve(opts.out);
const W = 1440;
const H = 900;

/** Caption text per step: [title, subtitle]. Functions receive values read from the page. */
const CAPTIONS = {
  en: {
    intro: ["Agent FSM Simulator", "AI coding agents as finite state machines · React + TypeScript"],
    naive: ["Mission 3 · Research fan-out", "Naive harness: delegation = never, the orchestrator reads every page itself"],
    gemini: ["New: Gemini 4 Carbon, Neon and Hydrogen", "Official Google prices · Carbon orchestrates, Hydrogen runs the subagents"],
    delegate: ["Turn delegation on", "Subagents read the pages in their own context; only summaries travel up"],
    inspect: ["Click any agent", "Its state machine, context fill, cost and tool success update live"],
    outcome: ["Outcome and lesson", "Stars for finishing, cost and time · retry, new seed or benchmark"],
    bench: ["Benchmark", "Same mission, 20 seeds, 17 models: Anthropic, OpenAI, Google and Chinese labs"],
    mcp: ["Mission 6 · MCP overload", "30 MCP servers ≈ 130k tokens of tool schemas re-sent every turn"],
    toolSearch: ["Turn on tool search", "Deferred loading: the startup context drops before the first turn"],
    lab: ["Model lab", "Every profile is tagged official, reported or hypothetical, and editable"],
    import: ["Import your own harness", "npm run scan reads Claude Code, OpenCode and Codex locally · nothing is uploaded"],
    fleetNaive: ["Fleet mode · 1000 tasks in the database", "Naive setup: LLM dispatcher, racy claims, no lease, unlimited retries"],
    bottleneck: ["The LLM dispatcher is the bottleneck", "Few workers busy, duplicated claims, budget draining"],
    fleetGood: ["Run it like a real queue", "Code dispatcher, atomic claims, leases, capped retries, backoff, lint · Gemini 4 Hydrogen workers"],
    row: ["Click a database row", "Its own state machine, history and the agent that worked on it"],
    fleetOutcome: (r) => [`${r.delivered} delivered · ${r.reverts} reverts · ${r.cost}`, "Same 1000 tasks: the harness made the difference"],
    swarmSpec: ["Swarm mode · pentest with specialists", "An orchestrator routes each node to a specialist, who only tests what its skill expects"],
    swarmNaive: ["Eight identical agents, no substrate", "No claims, no shared DB, no chat: they step on each other and retest the same nodes"],
    swarmGood: ["Substrate, shared graph DB, chat and leaders", "Claims as dashed rings · messages fly between agents · ♛ leaders the swarm can depose"],
    swarmAgent: ["Click an agent or a node", "Its job, what it knows, the artifacts it holds and its state machine"],
    swarmOutcome: (r) => [`${r.a} vulns found · ${r.b}`, "Same agents and model: the coordination made the difference"],
    orcaNaive: ["Orca mode · feature split three ways", "Naive: one shared folder, start-immediately, overlapping split, Yolo permissions"],
    orcaPain: ["↯ clobbered edits · ☢ risky commands", "Agents overwrite each other's half-finished edits and run commands nobody approved"],
    orcaGood: ["One git worktree per task", "wait-for-setup, shared node_modules, split along code boundaries, Manual approvals, careful review"],
    orcaOutcome: (r) => [`${r.a} landed · ${r.b} · bugs on main · incidents ${r.c}`, "Worktrees isolate the work; your review keeps main clean"],
    orcaQa: ["Checkout QA with a coordinator", "It ends its turn and sleeps until worker_done: no tokens burn while it waits"],
    lang: ["English / Español", "The whole interface switches language instantly"],
    outro: ["agent-fsm-simulator.vercel.app", "github.com/devjaime/agent-fsm-simulator"],
  },
  es: {
    intro: ["Agent FSM Simulator", "Agentes de código con IA como máquinas de estados finitos · React + TypeScript"],
    naive: ["Misión 3 · Investigación en abanico", "Harness ingenuo: delegación = nunca, el orquestador lee todas las páginas"],
    gemini: ["Nuevos: Gemini 4 Carbon, Neon y Hydrogen", "Precios oficiales de Google · Carbon orquesta, Hydrogen ejecuta los subagentes"],
    delegate: ["Activar la delegación", "Los subagentes leen las páginas en su propio contexto; solo suben resúmenes"],
    inspect: ["Hacé clic en cualquier agente", "Su máquina de estados, contexto, costo y éxito de herramientas en vivo"],
    outcome: ["Resultado y lección", "Estrellas por terminar, costo y tiempo · reintentar, otra semilla o comparar"],
    bench: ["Comparar modelos", "Misma misión, 20 semillas, 17 modelos: Anthropic, OpenAI, Google y laboratorios chinos"],
    mcp: ["Misión 6 · Sobrecarga de MCP", "30 servidores MCP ≈ 130k tokens de esquemas reenviados en cada turno"],
    toolSearch: ["Activar la búsqueda de herramientas", "Carga diferida: el contexto inicial baja antes del primer turno"],
    lab: ["Laboratorio de modelos", "Cada perfil indica si sus specs son oficiales, reportadas o hipotéticas, y se puede editar"],
    import: ["Importá tu propio harness", "npm run scan lee Claude Code, OpenCode y Codex localmente · no se sube nada"],
    fleetNaive: ["Modo flota · 1000 tareas en la base de datos", "Configuración ingenua: despachador LLM, reclamos con carrera, sin lease, reintentos sin tope"],
    bottleneck: ["El despachador LLM es el cuello de botella", "Pocos agentes trabajando, reclamos duplicados, el presupuesto se agota"],
    fleetGood: ["Manejala como una cola real", "Despachador de código, reclamos atómicos, leases, reintentos con tope, backoff, lint · agentes Gemini 4 Hydrogen"],
    row: ["Hacé clic en una fila de la base", "Su propia máquina de estados, su historial y el agente que la trabajó"],
    fleetOutcome: (r) => [`${r.delivered} entregado · ${r.reverts} reverts · ${r.cost}`, "Las mismas 1000 tareas: la diferencia la hizo el harness"],
    swarmSpec: ["Modo enjambre · pentest con especialistas", "Un orquestador enruta cada nodo a un especialista, que solo prueba lo que espera su skill"],
    swarmNaive: ["Ocho agentes idénticos, sin sustrato", "Sin reclamos, sin base compartida, sin chat: se pisan y vuelven a probar los mismos nodos"],
    swarmGood: ["Sustrato, base de grafos compartida, chat y líderes", "Reclamos como anillos punteados · mensajes que vuelan entre agentes · ♛ líderes que el enjambre puede deponer"],
    swarmAgent: ["Hacé clic en un agente o un nodo", "Su tarea, lo que conoce, los artefactos que tiene y su máquina de estados"],
    swarmOutcome: (r) => [`${r.a} vulns encontradas · ${r.b}`, "Mismos agentes y modelo: la diferencia la hizo la coordinación"],
    orcaNaive: ["Modo Orca · feature dividida en tres", "Ingenuo: una carpeta compartida, start-immediately, división solapada, permisos Yolo"],
    orcaPain: ["↯ ediciones pisadas · ☢ comandos riesgosos", "Los agentes pisan las ediciones a medias del otro y ejecutan comandos que nadie aprobó"],
    orcaGood: ["Un git worktree por tarea", "wait-for-setup, node_modules compartido, división por límites del código, aprobaciones Manual, revisión cuidadosa"],
    orcaOutcome: (r) => [`${r.a} integrado · ${r.b} · bugs en main · incidentes ${r.c}`, "Los worktrees aíslan el trabajo; tu revisión mantiene main limpio"],
    orcaQa: ["QA del checkout con coordinador", "Termina su turno y duerme hasta worker_done: no gasta tokens mientras espera"],
    lang: ["Español / English", "Toda la interfaz cambia de idioma al instante"],
    outro: ["agent-fsm-simulator.vercel.app", "github.com/devjaime/agent-fsm-simulator"],
  },
}[LANG];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(opts.channel === "chromium" ? {} : { channel: opts.channel });
const videoDir = mkdtempSync(join(tmpdir(), "agent-fsm-demo-"));
try {
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    locale: LANG === "es" ? "es-AR" : "en-US",
    recordVideo: { dir: videoDir, size: { width: W, height: H } },
  });
  await ctx.addInitScript((lang) => localStorage.setItem("agent-fsm-lang", lang), LANG);
  const page = await ctx.newPage();
  await tour(page);
  await ctx.close();
  saveVideo(readdirSync(videoDir).find((f) => f.endsWith(".webm")));
} finally {
  await browser.close();
  rmSync(videoDir, { recursive: true, force: true });
}

function saveVideo(webm) {
  if (!webm) throw new Error("Playwright produced no recording");
  const src = join(videoDir, webm);
  const mp4 = join(OUT, "demo.mp4");
  const ff = spawnSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-i", src, "-c:v", "libx264", "-preset", "slow", "-crf", "26",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4],
    { stdio: "inherit" },
  );
  if (ff.error || ff.status !== 0) {
    copyFileSync(src, join(OUT, "demo.webm"));
    console.warn(`ffmpeg unavailable or failed: kept ${join(OUT, "demo.webm")}`);
    return;
  }
  console.log(`Wrote ${mp4} and ${join(OUT, "screenshot-fleet.png")}`);
}

/** Scripted walk through every feature, with a caption overlay for each step. */
async function tour(page) {
  const wait = (ms) => page.waitForTimeout(ms);
  const caption = ([title, sub = ""]) =>
    page.evaluate(([t, s]) => {
      let el = document.getElementById("__cap");
      if (!el) {
        el = document.createElement("div");
        el.id = "__cap";
        el.style.cssText =
          "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;" +
          "background:rgba(13,17,23,.92);border:1px solid #4dabf7;border-radius:12px;padding:12px 22px;" +
          "font:600 20px system-ui;color:#e6edf3;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.5);" +
          "pointer-events:none;max-width:80%";
        document.body.appendChild(el);
      }
      el.textContent = t;
      if (s) {
        const sub = document.createElement("div");
        sub.style.cssText = "font-weight:400;font-size:15px;color:#9aa7b4;margin-top:4px";
        sub.textContent = s;
        el.appendChild(sub);
      }
    }, [title, sub]);
  const hideCaption = () => page.evaluate(() => document.getElementById("__cap")?.remove());
  const btn = (name) => page.getByRole("button", { name }).first();
  const play = () => page.locator("#play").click();
  const closeModal = async () => {
    await page.keyboard.press("Escape");
    await wait(400);
  };
  const waitOutcome = () => page.waitForSelector(".modal", { timeout: 60_000 });
  /** Reads the fleet outcome cells (delivered, cost, revert rate) in UI order. */
  const fleetResult = () =>
    page.locator(".modal b").evaluateAll((els) => {
      const [delivered, cost, reverts] = els.map((e) => e.textContent.trim());
      return { delivered, cost, reverts };
    });
  const fleetInputs = () =>
    page.locator("#left .card", { has: page.locator('option[value="queue"]') }).first().locator("select, input");
  const clickCanvas = async (fx, fy) => {
    const box = await page.locator("#tree").boundingBox();
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  };
  /** The first three outcome cells of the open modal, in UI order. */
  const outcomeCells = () =>
    page.locator(".modal .outcome-grid b").evaluateAll((els) => {
      const [a, b, c] = els.map((e) => e.textContent.trim());
      return { a, b, c };
    });
  const selectWith = (value) => page.locator("#left select", { has: page.locator(`option[value="${value}"]`) }).first();
  /** Ticks every checkbox of the mode's own settings card (the one offering `value`). */
  const checkAll = async (value) => {
    const card = page.locator("#left .card", { has: page.locator(`option[value="${value}"]`) }).first();
    for (const box of await card.locator("label.check input[type=checkbox]").all()) if (!(await box.isChecked())) await box.check();
  };
  const scrollLeft = (top) =>
    page.locator("#left").evaluate((el, y) => el.scrollTo({ top: y ?? el.scrollHeight, behavior: "smooth" }), top);

  // 1. Intro and help
  await page.goto(opts.url);
  await page.waitForSelector(".modal");
  await caption(CAPTIONS.intro);
  await wait(3500);
  await closeModal();

  // 2. Naive research mission: everything in one context
  await page.selectOption("#scenario", "research-fanout");
  await page.selectOption("#speed", "25");
  await caption(CAPTIONS.naive);
  await play();
  await wait(5500);
  await play();

  // 3. New Gemini 4 models, then turn on delegation
  await page.selectOption("#orch-model", "gemini-4-carbon");
  await page.selectOption("#sub-model", "gemini-4-hydrogen");
  await caption(CAPTIONS.gemini);
  await wait(3500);
  await page.locator("#left select").first().selectOption("auto");
  await btn(/^(Reset|Reiniciar)$/).click();
  await caption(CAPTIONS.delegate);
  await play();
  await wait(5000);
  await play();
  await clickCanvas(0.37, 0.47);
  await caption(CAPTIONS.inspect);
  await wait(3500);
  await play();
  await waitOutcome();
  await caption(CAPTIONS.outcome);
  await wait(3500);

  // 4. Benchmark every model
  await btn(/Benchmark all models|Comparar todos los modelos/).click();
  await caption(CAPTIONS.bench);
  await wait(7000);
  await closeModal();

  // 5. MCP overload and tool search
  await page.selectOption("#scenario", "mcp-overload");
  await caption(CAPTIONS.mcp);
  await wait(3000);
  const toolSearch = page
    .locator("#left label", { hasText: /Tool search|Búsqueda de herramientas/ })
    .locator("input[type=checkbox]")
    .first();
  await toolSearch.scrollIntoViewIfNeeded();
  if (!(await toolSearch.isChecked())) await toolSearch.click();
  await caption(CAPTIONS.toolSearch);
  await wait(1500);
  await scrollLeft(0);
  await wait(2500);

  // 6. Model lab (open on the Gemini 4 Carbon orchestrator) and harness import
  await scrollLeft();
  const lab = page.locator("details.lab").first();
  if (!(await lab.evaluate((d) => d.open))) await lab.locator("summary").click();
  await wait(300);
  await scrollLeft();
  await caption(CAPTIONS.lab);
  await wait(4000);
  await scrollLeft(0);
  await caption(CAPTIONS.import);
  await wait(3500);

  // 7. Fleet mode: naive 1000-task run
  await page.selectOption("#scenario", "db-1000");
  await page.selectOption("#speed", "150");
  await caption(CAPTIONS.fleetNaive);
  await play();
  await wait(7000);
  await play();
  await caption(CAPTIONS.bottleneck);
  await wait(3000);

  // 8. Fleet mode: a well-run fleet (changing the fleet settings starts a fresh run)
  const f = fleetInputs();
  await f.nth(0).selectOption("queue");
  for (const i of [2, 3, 5]) if (!(await f.nth(i).isChecked())) await f.nth(i).check();
  await f.nth(4).fill("3");
  await f.nth(6).selectOption("lint");
  await f.nth(1).fill("150");
  await page.selectOption("#sub-model", "gemini-4-hydrogen");
  await caption(CAPTIONS.fleetGood);
  await play();
  await wait(4500);
  await play();
  await clickCanvas(0.42, 0.35);
  await hideCaption();
  await wait(300);
  await page.screenshot({ path: join(OUT, "screenshot-fleet.png") });
  await caption(CAPTIONS.row);
  await wait(4000);
  await play();
  await waitOutcome();
  const result = await fleetResult();
  console.log("Fleet outcome:", result);
  await caption(CAPTIONS.fleetOutcome(result));
  await wait(4500);
  await closeModal();

  // 9. Swarm mode: specialists, then a swarm without and with coordination
  await page.selectOption("#scenario", "swarm-specialists");
  await scrollLeft(0);
  await page.selectOption("#orch-model", "claude-opus-5-5");
  await page.selectOption("#sub-model", "claude-sonnet-5-5");
  await page.selectOption("#speed", "25");
  await caption(CAPTIONS.swarmSpec);
  await play();
  await wait(4500);
  await play();
  await page.selectOption("#scenario", "swarm-substrate");
  await caption(CAPTIONS.swarmNaive);
  await play();
  await wait(4500);
  await play();
  await checkAll("swarm");
  await scrollLeft(0);
  await caption(CAPTIONS.swarmGood);
  await play();
  await wait(6000);
  await play();
  await clickCanvas(0.5, 0.5);
  await caption(CAPTIONS.swarmAgent);
  await wait(3000);
  await page.selectOption("#speed", "60");
  await play();
  await waitOutcome();
  const swarm = await outcomeCells();
  console.log("Swarm outcome:", swarm);
  await caption(CAPTIONS.swarmOutcome(swarm));
  await wait(4000);
  await closeModal();

  // 10. Orca mode: one shared folder, then a worktree per task
  await page.selectOption("#scenario", "orca-feature-split");
  await page.selectOption("#speed", "25");
  await caption(CAPTIONS.orcaNaive);
  await play();
  await wait(4500);
  await caption(CAPTIONS.orcaPain);
  await wait(3500);
  await play();
  await selectWith("worktrees").selectOption("worktrees");
  await selectWith("wait-for-setup").selectOption("wait-for-setup");
  await selectWith("manual").selectOption("manual");
  await checkAll("worktrees");
  await scrollLeft(0);
  await caption(CAPTIONS.orcaGood);
  await play();
  await wait(6000);
  await page.selectOption("#speed", "60");
  await waitOutcome();
  const orca = await outcomeCells();
  console.log("Orca outcome:", orca);
  await caption(CAPTIONS.orcaOutcome(orca));
  await wait(4000);
  await closeModal();
  await page.selectOption("#scenario", "orca-checkout-qa");
  await selectWith("worktrees").selectOption("worktrees");
  await selectWith("event").selectOption("event");
  await page.selectOption("#speed", "10");
  await caption(CAPTIONS.orcaQa);
  await play();
  await wait(6000);
  await play();

  // 11. Language toggle: show the other language, then come back
  const [other, own] = LANG === "es" ? [/^EN$/, /^ES$/] : [/^ES$/, /^EN$/];
  await caption(CAPTIONS.lang);
  await btn(other).click();
  await wait(1800);
  await btn(own).click();
  await wait(1700);
  await caption(CAPTIONS.outro);
  await wait(3500);
  await hideCaption();
}
