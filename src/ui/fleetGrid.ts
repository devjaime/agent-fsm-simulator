import { TASK_STATUSES, type FleetSimulation } from "../domain/fleet";
import { TERMINAL } from "../domain/fsm";
import { t } from "./i18n";
import { fitCanvas, STATE_COLORS, TASK_COLORS, UI, withAlpha } from "./theme";

interface Layout {
  x0: number;
  y0: number;
  cell: number;
  cols: number;
  dispatcher: { x: number; y: number; w: number; h: number } | null;
}

const PAD = 10;
const HEADER = 22;
const DISPATCHER_H = 26;
const GAP = 1;

/**
 * The task table as a grid: one cell per row, colored by its status. A claimed row shows
 * its agent's FSM state; a claimed row with no live agent (crashed, no lease) blinks red.
 */
export class FleetGridView {
  private layout: Layout | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** Returns `task-<id>`, `dispatcher` or null for a click at client coordinates. */
  hitTest(clientX: number, clientY: number): string | null {
    const l = this.layout;
    if (!l) return null;
    const r = this.canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    const d = l.dispatcher;
    if (d && x >= d.x && x <= d.x + d.w && y >= d.y && y <= d.y + d.h) return "dispatcher";
    const col = Math.floor((x - l.x0) / l.cell);
    const row = Math.floor((y - l.y0) / l.cell);
    if (col < 0 || col >= l.cols || row < 0) return null;
    const idx = row * l.cols + col;
    return idx >= 0 ? `task-${idx + 1}` : null;
  }

  draw(sim: FleetSimulation, selectedId: string, now: number): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    ctx.clearRect(0, 0, w, h);
    const n = sim.tasks.length;

    // Header: status counters.
    ctx.font = "11px ui-monospace, monospace";
    ctx.textBaseline = "middle";
    let x = PAD;
    const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<string, number>;
    for (const task of sim.tasks) counts[task.status]++;
    for (const s of TASK_STATUSES) {
      ctx.fillStyle = TASK_COLORS[s];
      ctx.fillRect(x, PAD + 2, 9, 9);
      ctx.fillStyle = UI.text;
      const label = `${t(`task.${s}`)} ${counts[s]}`;
      ctx.fillText(label, x + 13, PAD + 7);
      x += ctx.measureText(label).width + 26;
    }

    let top = PAD + HEADER;
    let dispatcher: Layout["dispatcher"] = null;
    const d = sim.dispatcher;
    if (d) {
      const fill = Math.min(1.2, (d.ctxBase + d.ctxHistory) / d.model.contextWindow);
      dispatcher = { x: PAD, y: top, w: w - PAD * 2, h: DISPATCHER_H - 6 };
      ctx.fillStyle = selectedId === "dispatcher" ? "#262b33" : "#1a1e24";
      ctx.fillRect(dispatcher.x, dispatcher.y, dispatcher.w, dispatcher.h);
      ctx.fillStyle = fill >= 1 ? "#ff2d55" : fill > 0.7 ? UI.bad : fill > 0.4 ? UI.warn : UI.ok;
      ctx.fillRect(dispatcher.x, dispatcher.y, Math.min(1, fill) * dispatcher.w, dispatcher.h);
      ctx.fillStyle = "#0d0f13";
      ctx.fillText(`${t("grid.dispatcher")} · ${Math.round(fill * 100)}% · ${t(`state.${d.state}`)}`, dispatcher.x + 6, dispatcher.y + dispatcher.h / 2);
      top += DISPATCHER_H;
    }

    // Grid: the largest square cell that fits n rows in the remaining box.
    const bw = w - PAD * 2;
    const bh = Math.max(20, h - top - PAD);
    let cell = Math.floor(Math.sqrt((bw * bh) / Math.max(1, n)));
    while (cell > 3 && Math.ceil(n / Math.floor(bw / cell)) * cell > bh) cell--;
    const cols = Math.max(1, Math.floor(bw / cell));
    const x0 = PAD + Math.floor((bw - cols * cell) / 2);
    this.layout = { x0, y0: top, cell, cols, dispatcher };

    const blink = Math.sin(now / 180) > 0;
    const pulse = 0.7 + 0.3 * Math.sin(now / 220);
    const size = Math.max(1, cell - GAP);
    for (let i = 0; i < n; i++) {
      const task = sim.tasks[i];
      const cx = x0 + (i % cols) * cell;
      const cy = top + Math.floor(i / cols) * cell;
      let color = TASK_COLORS[task.status];
      let alpha = 1;
      if (task.status === "claimed") {
        const agent = latestLiveAgent(sim, task.agentIds);
        if (agent) {
          color = STATE_COLORS[agent.state];
          alpha = pulse;
        } else color = blink ? UI.bad : "#3a1d24";
      }
      ctx.fillStyle = alpha < 1 ? withAlpha(color, alpha) : color;
      ctx.fillRect(cx, cy, size, size);
      if (task.live > 1 && size >= 4) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(cx + size / 2 - 1, cy + size / 2 - 1, 2, 2);
      }
      if (`task-${task.id}` === selectedId) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 1, cy - 1, size + 2, size + 2);
      }
    }
  }
}

function latestLiveAgent(sim: FleetSimulation, ids: string[]) {
  for (let i = ids.length - 1; i >= 0; i--) {
    const a = sim.agent(ids[i]);
    if (a && !TERMINAL.has(a.state)) return a;
  }
  return null;
}
