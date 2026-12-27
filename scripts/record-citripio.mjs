#!/usr/bin/env node
// Records Citripio Lab from a written request to a run in the simulator, and checks each step:
// the script fails if a state, the ZIP round trip or the "nothing leaves the browser" claim does not hold.
//
//   npm run record:lab                                # Spanish, against the live site
//   npm run record:lab -- --lang en                   # English UI, request and captions
//   npm run record:lab -- --url http://localhost:5173 # against a local dev server
//
// Writes docs/citripio-demo.<lang>.mp4. Options: --url, --out, --lang <es|en>, --channel.
// Needs Google Chrome (or --channel chromium) and ffmpeg.

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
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
const size = { width: 1440, height: 900 };

const TEXT = {
  en: {
    input: "Improve the performance of my app without changing its current behavior.",
    answers: ["The product list takes 4 seconds to load.", "It loads in under 1 second with the same data.", "Store customers, mostly on their phones.", "Next.js with PostgreSQL.", "All existing tests still pass."],
    states: { questions: "Questions", review: "Your review", ready: "Ready" },
    ui: { analyze: "Analyze", apply: "Apply answers", accept: "Accept", zip: "Download ZIP", download: /^Download \d+/, open: "Open a package", send: "Send to simulator", connect: "Connect your AI", restart: "New" },
    captions: {
      intro: ["Citripio Lab · Human Intent Compiler", "Think in human language. Compile for AI agents. (Experimental)"],
      type: ["1. Describe what you want", "It doesn't have to be complete: finding the gaps is the point"],
      questions: ["2. Citripio asks about what's missing", "Offline rules find the gaps. No AI model is involved"],
      answers: ["You answer", "Your answers are marked as yours. You can skip a question or let the agent decide"],
      review: ["3. Facts and inferences are kept separate", "Each item shows where it came from. Assumptions only count if you accept them"],
      ready: ["Approved, compiled and validated", "Validated means nothing required is still open and no requirement was lost"],
      formats: ["4. One intent, several formats", "Markdown, JSON, YAML, a diff against the original, and files for your harness"],
      flow: ["Every step is a declared transition", "The log only stores state names, never your text"],
      quality: ["A checklist backed by evidence, not a score", "Only you can say whether it matches what you meant"],
      compare: ["5. Compare both prompts in the simulator", "The engine doesn't read the prompts. Each number is labeled as counted, estimated or simulated"],
      zip: ["6. Export a package", "Skills and project files aren't selected by default, because they affect future sessions"],
      reopen: ["Reopen the ZIP you downloaded", "Same intent, validated against its schema"],
      connect: ["Connect your own AI (optional)", "Each option shows what it needs and who pays. Keys stay in memory only"],
      simulate: ["7. Send it to the simulator", "Your request becomes a scenario for the agent state machine"],
      outro: ["Nothing you typed left the browser in this demo", "agent-fsm-simulator.vercel.app/#citripio"],
    },
  },
  es: {
    input: "Mejora el rendimiento de mi aplicación sin cambiar su comportamiento actual.",
    answers: ["La lista de productos tarda 4 segundos en cargar.", "Carga en menos de 1 segundo con los mismos datos.", "Clientes de la tienda, casi siempre desde el teléfono.", "Next.js con PostgreSQL.", "Todas las pruebas existentes siguen pasando."],
    states: { questions: "Preguntas", review: "Tu revisión", ready: "Listo" },
    ui: { analyze: "Analizar", apply: "Aplicar respuestas", accept: "Aceptar", zip: "Descargar ZIP", download: /^Descargar \d+/, open: "Abrir un paquete", send: "Enviar al simulador", connect: "Conecta tu IA", restart: "Nuevo" },
    captions: {
      intro: ["Citripio Lab · Compilador de intención humana", "Piensa en lenguaje humano. Compila para agentes de IA. (Experimental)"],
      type: ["1. Describe lo que quieres", "Puede estar incompleto: la idea es encontrar lo que falta"],
      questions: ["2. Pregunta por lo que falta", "Las reglas offline encuentran los vacíos. No se llamó a ningún modelo de IA"],
      answers: ["Tú respondes", "Lo que dices queda marcado como tuyo. Puedes omitir una pregunta o dejar que decida el agente"],
      review: ["3. Los hechos y las inferencias van separados", "Cada punto muestra su origen. Un supuesto solo cuenta si lo aceptas"],
      ready: ["Aprobado, compilado y validado", "Validado significa que no queda nada bloqueante y que no se perdió ningún requisito"],
      formats: ["4. Una intención, varios formatos", "Markdown, JSON, YAML, diferencias con el original y archivos para tu harness"],
      flow: ["Cada paso es una transición declarada", "El registro guarda nombres de estados, nunca tu texto"],
      quality: ["Una lista con evidencia, no un puntaje", "Solo tú puedes decir si expresa lo que querías"],
      compare: ["5. Compara ambos prompts en el simulador", "El motor no lee el prompt. Cada número indica si fue contado, estimado o simulado"],
      zip: ["6. Exporta un paquete", "Las skills y los archivos del proyecto empiezan sin marcar: afectan sesiones futuras"],
      reopen: ["El ZIP descargado se vuelve a abrir", "La misma intención, validada contra su esquema"],
      connect: ["Conecta tu IA, si quieres", "Cada opción indica qué necesita y quién paga. Las claves quedan en memoria"],
      simulate: ["7. Envíalo al simulador", "Tu pedido se convierte en un escenario de la máquina de estados"],
      outro: ["Ningún pedido salió del navegador en esta demo", "agent-fsm-simulator.vercel.app/#citripio"],
    },
  },
}[opts.lang];
if (!TEXT) throw new Error(`--lang must be es or en, got ${opts.lang}`);

const out = resolve(opts.out);
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "citripio-demo-"));
const browser = await chromium.launch(opts.channel === "chromium" ? {} : { channel: opts.channel });
try {
  const ctx = await browser.newContext({ viewport: size, locale: opts.lang, acceptDownloads: true, recordVideo: { dir: work, size } });
  await ctx.addInitScript((lang) => {
    localStorage.setItem("agent-fsm-lang", lang);
    localStorage.setItem("agent-fsm-help-seen", "1");
  }, opts.lang);
  const opened = Date.now();
  let ready = opened;
  const page = await ctx.newPage();
  const problems = [];
  const origin = new URL(opts.url).origin;
  page.on("request", (r) => /^https?:/.test(r.url()) && new URL(r.url()).origin !== origin && problems.push(`outside request: ${r.url()}`));
  page.on("request", (r) => r.method() !== "GET" && problems.push(`${r.method()} request: ${r.url()}`));
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  await tour(page, () => (ready = Date.now()), () => check(problems.length === 0, `quiet network and no errors ${problems.join("; ")}`));
  await ctx.close();
  const mp4 = join(out, `citripio-demo.${opts.lang}.mp4`);
  const ff = spawnSync("ffmpeg", ["-y", "-loglevel", "error",
    // Leaves out the blank frames of the page load.
    "-ss", String((ready - opened) / 1000 + 0.3), "-i", join(work, readdirSync(work).find((f) => f.endsWith(".webm"))),
    "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4], { stdio: "inherit" });
  if (ff.status !== 0) throw new Error("ffmpeg failed or is not installed");
  console.log(`Wrote ${mp4}`);
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}

function check(ok, what) {
  if (!ok) throw new Error(`Check failed: ${what}`);
  console.log(`ok  ${what.trim()}`);
}

async function tour(page, started, quiet) {
  const { ui, states } = TEXT;
  const wait = (ms) => page.waitForTimeout(ms);
  const lab = page.locator(".lab-root");
  const dialog = page.locator("dialog[open]");
  const button = (name, root = lab) => root.getByRole("button", { name }).first();
  const caption = (key) => page.evaluate(([title, sub]) => {
    document.getElementById("__cap")?.remove();
    const el = Object.assign(document.createElement("div"), { id: "__cap" });
    // A popover stays above modal dialogs.
    el.popover = "manual";
    el.style.cssText = "position:fixed;inset:auto auto 24px 50%;transform:translateX(-50%);margin:0;background:rgba(13,17,23,.95);border:1px solid #b5ea4b;border-radius:12px;" +
      "padding:12px 22px;font:600 20px system-ui;color:#e6edf3;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.5);pointer-events:none;max-width:80%";
    el.append(title, Object.assign(document.createElement("div"), { textContent: sub, style: "font-weight:400;font-size:15px;color:#9aa7b4;margin-top:4px" }));
    document.body.append(el);
    el.showPopover();
  }, TEXT.captions[key]);
  const state = async (name) => {
    await page.waitForFunction((s) => document.querySelector("#lab-state")?.textContent === s, name, { timeout: 5000 });
    check(true, `state: ${name}`);
  };

  await page.goto(new URL("#citripio", opts.url).href);
  await page.waitForSelector("#lab-input");
  await caption("intro");
  started();
  await wait(3500);

  await caption("type");
  await page.locator("#lab-input").pressSequentially(TEXT.input, { delay: 32 });
  await wait(1200);
  await page.click("#lab-analyze");
  await state(states.questions);
  await caption("questions");
  await wait(4500);

  await caption("answers");
  const fields = page.locator(".questions .question input");
  check((await fields.count()) === TEXT.answers.length, `${TEXT.answers.length} questions`);
  for (const [i, answer] of TEXT.answers.entries()) await fields.nth(i).pressSequentially(answer, { delay: 14 });
  await wait(1200);
  await button(ui.apply).click();
  await state(states.review);
  const accept = lab.getByRole("button", { name: ui.accept, exact: true });
  await accept.first().evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
  await caption("review");
  await wait(4500);
  while (await accept.count()) await accept.first().click();
  await wait(1000);
  await page.click("#lab-approve");
  await state(states.ready);
  await caption("ready");
  await wait(3500);

  await caption("formats");
  for (const tab of ["JSON", "YAML", "Diff", "Harness", "Markdown"]) {
    await lab.getByRole("button", { name: tab, exact: true }).click();
    await wait(1300);
  }
  await page.click("#lab-tab-flow");
  await caption("flow");
  await wait(4000);
  await page.click("#lab-tab-quality");
  await caption("quality");
  await wait(3500);
  await page.click("#lab-tab-compare");
  await page.click("#lab-compare");
  await caption("compare");
  await wait(5500);

  await button(ui.zip).click();
  await caption("zip");
  await wait(4000);
  const [download] = await Promise.all([page.waitForEvent("download"), button(ui.download, dialog).click()]);
  const zip = join(work, download.suggestedFilename());
  await download.saveAs(zip);
  check(/\.zip$/.test(zip), `downloaded ${download.suggestedFilename()}`);
  if (await dialog.count()) await page.keyboard.press("Escape");
  await wait(600);
  await lab.getByRole("button", { name: ui.restart, exact: true }).click();
  await wait(1200);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(ui.open).click()]);
  await chooser.setFiles(zip);
  await state(states.review);
  await page.click("#lab-tab-analysis");
  await page.waitForFunction((text) => document.querySelector(".analysis")?.innerText.includes(text), TEXT.answers[0], { timeout: 5000 });
  check((await page.locator(".analysis").innerText()).includes(TEXT.input), "the ZIP round trip keeps the intent and the answers");
  await caption("reopen");
  await wait(3500);

  await button(ui.connect).click();
  await caption("connect");
  for (const name of ["Manual Harness Mode", "Codex App Server", "Ollama"]) {
    await button(name, dialog).click();
    await wait(1700);
  }
  await page.keyboard.press("Escape");
  await wait(500);

  if (await page.locator("#lab-approve:enabled").count()) await page.click("#lab-approve");
  await state(states.ready);
  await button(ui.send).click();
  await page.selectOption("#speed", "25");
  await caption("simulate");
  await wait(1500);
  await page.click("#play");
  await wait(5500);
  check((await page.locator(".scenario").first().innerText()).length > 0, "the simulator runs the new scenario");
  await page.locator("#nav-lab:visible").click();
  quiet();
  await caption("outro");
  await wait(3500);
}
