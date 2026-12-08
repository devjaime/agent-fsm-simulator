import type { Simulation } from "../domain/engine";
import { t } from "./i18n";
import { AGENT_PALETTE, fitCanvas, UI, withAlpha } from "./theme";

/** Context fill (% of each agent's own window) over simulated time. */
export function drawChart(canvas: HTMLCanvasElement, sim: Simulation, selectedId: string): void {
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const m = { l: 38, r: 10, t: 8, b: 20 };
  const pw = w - m.l - m.r;
  const ph = h - m.t - m.b;
  let maxFill = 1;
  for (const arr of sim.samples.values()) for (const s of arr) maxFill = Math.max(maxFill, s.fill);
  const yMax = Math.min(2.5, maxFill > 1 ? maxFill * 1.05 : 1);
  const tMax = Math.max(60, sim.t);
  const X = (t: number) => m.l + (t / tMax) * pw;
  const Y = (f: number) => m.t + ph - (f / yMax) * ph;

  ctx.font = "10px ui-monospace, monospace";
  ctx.textAlign = "right";
  for (const g of [0.25, 0.5, 0.75, 1]) {
    ctx.strokeStyle = g === 1 ? withAlpha(UI.bad, 0.7) : "#20252d";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m.l, Y(g));
    ctx.lineTo(w - m.r, Y(g));
    ctx.stroke();
    ctx.fillStyle = g === 1 ? UI.bad : UI.muted;
    ctx.fillText(`${g * 100}%`, m.l - 4, Y(g) + 3);
  }
  const s = sim.cfg.settings;
  if (s.autoCompact) {
    ctx.strokeStyle = "#da77f2";
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(m.l, Y(s.compactThreshold));
    ctx.lineTo(w - m.r, Y(s.compactThreshold));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#da77f2";
    ctx.textAlign = "left";
    ctx.fillText(t("chart.autocompact"), m.l + 4, Y(s.compactThreshold) - 3);
  }
  ctx.fillStyle = UI.muted;
  ctx.textAlign = "center";
  const step = niceStep(tMax / 6);
  for (let t = 0; t <= tMax; t += step) ctx.fillText(`${t}s`, X(t), h - 5);

  sim.agents.forEach((a, i) => {
    const arr = sim.samples.get(a.id);
    if (!arr || arr.length < 2) return;
    const isRoot = a.role === "orchestrator";
    const selected = a.id === selectedId;
    ctx.strokeStyle = isRoot ? "#f1f3f5" : withAlpha(AGENT_PALETTE[(i - 1) % AGENT_PALETTE.length], selected ? 1 : 0.65);
    ctx.lineWidth = selected ? 2.6 : isRoot ? 2 : 1.2;
    ctx.beginPath();
    arr.forEach((p, j) => (j === 0 ? ctx.moveTo(X(p.t), Y(Math.min(p.fill, yMax))) : ctx.lineTo(X(p.t), Y(Math.min(p.fill, yMax)))));
    ctx.stroke();
  });
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  for (const k of [1, 2, 5, 10]) if (k * p >= raw) return k * p;
  return 10 * p;
}
