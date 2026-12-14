import type { LaneStatus, OrcaSimulation } from "../domain/orca";
import type { SwarmSimulation } from "../domain/swarm";
import { t } from "./i18n";
import { fitCanvas, LANE_COLORS, UI, withAlpha } from "./theme";

interface Frame {
  ctx: CanvasRenderingContext2D;
  X: (s: number) => number;
  Y: (f: number) => number;
  m: { l: number; r: number; t: number; b: number };
  w: number;
}

function frame(canvas: HTMLCanvasElement, tNow: number, minT: number): Frame {
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const m = { l: 38, r: 10, t: 22, b: 20 };
  const pw = w - m.l - m.r;
  const ph = h - m.t - m.b;
  const tMax = Math.max(minT, tNow);
  const X = (x: number) => m.l + (x / tMax) * pw;
  const Y = (f: number) => m.t + ph - f * ph;
  ctx.font = "10px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  for (const g of [0.25, 0.5, 0.75, 1]) {
    ctx.strokeStyle = "#20252d";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m.l, Y(g));
    ctx.lineTo(w - m.r, Y(g));
    ctx.stroke();
    ctx.fillStyle = UI.muted;
    ctx.fillText(`${g * 100}%`, m.l - 4, Y(g) + 3);
  }
  ctx.textAlign = "center";
  const step = niceStep(tMax / 6);
  for (let x = 0; x <= tMax; x += step) ctx.fillText(`${x}s`, X(x), h - 5);
  return { ctx, X, Y, m, w };
}

function line(f: Frame, pts: [number, number][], color: string, dash: number[] = []): void {
  const { ctx, X, Y } = f;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.setLineDash(dash);
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(X(x), Y(y)) : ctx.lineTo(X(x), Y(y))));
  ctx.stroke();
  ctx.setLineDash([]);
}

function legend(f: Frame, items: [string, string][]): void {
  const { ctx, m } = f;
  ctx.textAlign = "left";
  let x = m.l + 6;
  for (const [color, label] of items) {
    ctx.fillStyle = color;
    ctx.fillRect(x, m.t - 15, 10, 3);
    ctx.fillStyle = UI.text;
    ctx.fillText(label, x + 14, m.t - 10);
    x += ctx.measureText(label).width + 28;
  }
}

/** Vulns found and surface explored (% of totals), with live agents dashed. */
export function drawSwarmChart(canvas: HTMLCanvasElement, sim: SwarmSimulation): void {
  const f = frame(canvas, sim.t, sim.cfg.scenario.challenge.maxTime / 2);
  const s = sim.samples;
  const tt = sim.totals();
  const goal = sim.cfg.scenario.challenge.minFound;
  f.ctx.strokeStyle = withAlpha(UI.bad, 0.4);
  f.ctx.setLineDash([2, 4]);
  f.ctx.beginPath();
  f.ctx.moveTo(f.m.l, f.Y(goal));
  f.ctx.lineTo(f.w - f.m.r, f.Y(goal));
  f.ctx.stroke();
  f.ctx.setLineDash([]);
  if (s.length >= 2) {
    const agents = Math.max(1, sim.agents.filter((a) => a.role !== "orchestrator").length);
    line(f, s.map((p) => [p.t, p.explored / Math.max(1, tt.nodes)]), "#4dabf7");
    line(f, s.map((p) => [p.t, p.found / Math.max(1, tt.vulns)]), UI.bad);
    line(f, s.map((p) => [p.t, Math.min(1, p.active / agents)]), "#f1f3f5", [4, 3]);
  }
  legend(f, [
    [UI.bad, t("sc.found")],
    ["#4dabf7", t("sc.explored")],
    ["#f1f3f5", t("sc.active")],
  ]);
}

const STACK: LaneStatus[] = ["merged", "reported", "archived", "failed", "conflict", "merging", "ci", "review", "working", "setup", "creating", "queued"];

/** Worktree lifecycle over time, stacked (% of worktrees), with the human's queue dashed. */
export function drawOrcaChart(canvas: HTMLCanvasElement, sim: OrcaSimulation): void {
  const f = frame(canvas, sim.t, sim.cfg.scenario.challenge.maxTime / 2);
  const s = sim.samples;
  const n = Math.max(1, sim.lanes.length);
  const { ctx, X, Y } = f;
  if (s.length >= 2) {
    const base = new Array<number>(s.length).fill(0);
    for (const status of STACK) {
      ctx.fillStyle = withAlpha(LANE_COLORS[status], status === "queued" ? 0.3 : 0.8);
      ctx.beginPath();
      s.forEach((p, i) => {
        const y = Y((base[i] + p.counts[status]) / n);
        if (i === 0) ctx.moveTo(X(p.t), y);
        else ctx.lineTo(X(p.t), y);
      });
      for (let i = s.length - 1; i >= 0; i--) ctx.lineTo(X(s[i].t), Y(base[i] / n));
      ctx.closePath();
      ctx.fill();
      s.forEach((p, i) => (base[i] += p.counts[status]));
    }
    line(f, s.map((p) => [p.t, Math.min(1, p.queue / Math.max(4, n))]), "#f1f3f5", [4, 3]);
  }
  legend(f, [["#f1f3f5", t("oc.queue")]]);
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  for (const k of [1, 2, 5, 10]) if (k * p >= raw) return k * p;
  return 10 * p;
}
