#!/usr/bin/env node
// Records the feature tour (docs/demo.mp4) and the fleet screenshot (docs/screenshot-fleet.png).
//
//   npm run record                                  # against the live site
//   npm run record -- --url http://localhost:5173   # against a local dev server
//
// Options: --url <url>, --out <dir> (default: docs), --channel <chrome|msedge|chromium>.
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
    channel: { type: "string", default: "chrome" },
  },
});
const OUT = resolve(opts.out);
const W = 1440;
const H = 900;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(opts.channel === "chromium" ? {} : { channel: opts.channel });
const videoDir = mkdtempSync(join(tmpdir(), "agent-fsm-demo-"));
try {
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    locale: "en-US",
    recordVideo: { dir: videoDir, size: { width: W, height: H } },
  });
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
  const caption = (title, sub = "") =>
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
  const play = () => btn(/Play/).click();
  const pause = () => btn(/Pause/).click();
  const closeModal = async () => {
    await page.keyboard.press("Escape");
    await wait(400);
  };
  const waitOutcome = () => page.waitForSelector(".modal", { timeout: 60_000 });
  const fleetInputs = () =>
    page.locator("#left .card", { has: page.locator('option[value="queue"]') }).first().locator("select, input");
  const clickCanvas = async (fx, fy) => {
    const box = await page.locator("#tree").boundingBox();
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  };
  const scrollLeft = (top) =>
    page.locator("#left").evaluate((el, y) => el.scrollTo({ top: y ?? el.scrollHeight, behavior: "smooth" }), top);

  // 1. Intro and help
  await page.goto(opts.url);
  await page.waitForSelector(".modal");
  await caption("Agent FSM Simulator", "AI coding agents as finite state machines · React + TypeScript");
  await wait(3500);
  await closeModal();

  // 2. Naive research mission: everything in one context
  await page.selectOption("#scenario", "research-fanout");
  await page.selectOption("#speed", "25");
  await caption("Mission 3 · Research fan-out", "Naive harness: delegation = never, the orchestrator reads every page itself");
  await play();
  await wait(5500);
  await pause();

  // 3. Turn on delegation
  await page.locator("#left select").first().selectOption("auto");
  await btn(/^Reset$/).click();
  await caption("Turn delegation on", "Subagents read the pages in their own context; only summaries travel up");
  await play();
  await wait(5000);
  await pause();
  await clickCanvas(0.37, 0.47);
  await caption("Click any agent", "Its state machine, context fill, cost and tool success update live");
  await wait(3500);
  await play();
  await waitOutcome();
  await caption("Outcome and lesson", "Stars for finishing, cost and time · retry, new seed or benchmark");
  await wait(3500);

  // 4. Benchmark every model
  await btn(/Benchmark all models/).click();
  await caption("Benchmark", "Same mission, 20 seeds, every model: Anthropic, OpenAI, Google and Chinese labs");
  await wait(7000);
  await closeModal();

  // 5. MCP overload and tool search
  await page.selectOption("#scenario", "mcp-overload");
  await caption("Mission 6 · MCP overload", "30 MCP servers ≈ 130k tokens of tool schemas re-sent every turn");
  await wait(3000);
  const toolSearch = page.locator("#left label", { hasText: "Tool search" }).locator("input[type=checkbox]").first();
  await toolSearch.scrollIntoViewIfNeeded();
  if (!(await toolSearch.isChecked())) await toolSearch.click();
  await caption("Turn on tool search", "Deferred loading: the startup context drops before the first turn");
  await wait(1500);
  await scrollLeft(0);
  await wait(2500);

  // 6. Model lab and harness import
  await scrollLeft();
  await caption("Model lab", "Every profile is tagged official, reported or hypothetical, and editable");
  await wait(3500);
  await scrollLeft(0);
  await caption("Import your own harness", "npm run scan reads Claude Code, OpenCode and Codex locally · nothing is uploaded");
  await wait(3500);

  // 7. Fleet mode: naive 1000-task run
  await page.selectOption("#scenario", "db-1000");
  await page.selectOption("#speed", "150");
  await caption("Fleet mode · 1000 tasks in the database", "Naive setup: LLM dispatcher, racy claims, no lease, unlimited retries");
  await play();
  await wait(7000);
  await pause();
  await caption("The LLM dispatcher is the bottleneck", "Few workers busy, duplicated claims, budget draining");
  await wait(3000);

  // 8. Fleet mode: a well-run fleet (changing the fleet settings starts a fresh run)
  const f = fleetInputs();
  await f.nth(0).selectOption("queue");
  for (const i of [2, 3, 5]) if (!(await f.nth(i).isChecked())) await f.nth(i).check();
  await f.nth(4).fill("3");
  await f.nth(6).selectOption("lint");
  await f.nth(1).fill("150");
  await caption("Run it like a real queue", "Code dispatcher, atomic claims, leases, capped retries, backoff, lint check");
  await play();
  await wait(4500);
  await pause();
  await clickCanvas(0.42, 0.35);
  await hideCaption();
  await wait(300);
  await page.screenshot({ path: join(OUT, "screenshot-fleet.png") });
  await caption("Click a database row", "Its own state machine, history and the agent that worked on it");
  await wait(4000);
  await play();
  await waitOutcome();
  await caption("97% delivered · 2% reverts", "Same 1000 tasks, same models: the harness made the difference");
  await wait(4000);
  await closeModal();

  // 9. Spanish
  await btn(/^ES$/).click();
  await caption("English / Español", "The whole interface switches language instantly");
  await wait(3500);
  await btn(/^EN$/).click();
  await caption("agent-fsm-simulator.vercel.app", "github.com/devjaime/agent-fsm-simulator");
  await wait(3500);
  await hideCaption();
}
