import type { FleetSimulation, TaskStatus } from "../domain/fleet";
import { t } from "./i18n";
import { fitCanvas, TASK_COLORS, UI, withAlpha } from "./theme";

/** Bottom-to-top stacking: finished rows at the bottom, the queue on top. */
const STACK: TaskStatus[] = ["merged", "reverted", "dead", "checking", "claimed", "pending"];

/** Task-table composition over time (stacked, % of rows) plus live agents (dashed, % of concurrency). */
export function drawFleetChart(canvas: HTMLCanvasElement, sim: FleetSimulation): void {
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const m = { l: 38, r: 10, t: 8, b: 20 };
  const pw = w - m.l - m.r;
  const ph = h - m.t - m.b;
  const n = Math.max(1, sim.tasks.length);
  const tMax = Math.max(60, sim.t);
  const X = (x: number) => m.l + (x / tMax) * pw;
  const Y = (f: number) => m.t + ph - f * ph;
  const samples = sim.samples;

  ctx.font = "10px ui-monospace, monospace";
  ctx.textAlign = "right";
  for (const g of [0.25, 0.5, 0.75, 1]) {
    ctx.strokeStyle = "#20252d";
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
  if (samples.length < 2) return;

  // Stacked areas.
  const base = new Array<number>(samples.length).fill(0);
  for (const status of STACK) {
    ctx.fillStyle = withAlpha(TASK_COLORS[status], status === "pending" ? 0.35 : 0.8);
    ctx.beginPath();
    samples.forEach((s, i) => {
      const y = Y((base[i] + s.counts[status]) / n);
      if (i === 0) ctx.moveTo(X(s.t), y);
      else ctx.lineTo(X(s.t), y);
    });
    for (let i = samples.length - 1; i >= 0; i--) ctx.lineTo(X(samples[i].t), Y(base[i] / n));
    ctx.closePath();
    ctx.fill();
    samples.forEach((s, i) => (base[i] += s.counts[status]));
  }

  // Live agents as a share of the concurrency limit.
  const cap = Math.max(1, sim.cfg.fleet.concurrency);
  ctx.strokeStyle = "#f1f3f5";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  samples.forEach((s, i) => (i === 0 ? ctx.moveTo(X(s.t), Y(Math.min(1, s.live / cap))) : ctx.lineTo(X(s.t), Y(Math.min(1, s.live / cap)))));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#f1f3f5";
  ctx.textAlign = "left";
  ctx.fillText(`- - ${t("fchart.live")} / ${cap}`, m.l + 4, m.t + 10);
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  for (const k of [1, 2, 5, 10]) if (k * p >= raw) return k * p;
  return 10 * p;
}
