import { TERMINAL } from "../domain/fsm";
import type { Lane, OrcaSimulation } from "../domain/orca";
import { t } from "./i18n";
import { fitCanvas, LANE_COLORS, STATE_COLORS, UI, withAlpha } from "./theme";

const LABEL_W = 150;
const STATUS_W = 150;
const MAIN_Y = 44;
const TOP = 76;
const BOTTOM = 92;
const FLASH_MS = 900;

/** Event glyphs drawn on a worktree's lane at the moment they happened. */
const GLYPHS: Record<string, { glyph: string; color: string }> = {
  or_conflict: { glyph: "⚡", color: "#ff4d6d" },
  or_yolo: { glyph: "☢", color: "#ff4d6d" },
  or_approval: { glyph: "✋", color: "#fcc419" },
  or_env_fail: { glyph: "⚠", color: "#ffa94d" },
  or_escaped: { glyph: "🐛", color: "#ff6b6b" },
  or_ci_fail: { glyph: "✕", color: "#ff6b6b" },
  or_annotate: { glyph: "✎", color: "#fcc419" },
  or_clobber: { glyph: "↯", color: "#ff922b" },
  or_port: { glyph: "⛔", color: "#ff922b" },
};

/** Events that flash the whole lane red when they happen. */
const FLASHERS = new Set(["or_clobber", "or_port", "or_yolo", "or_conflict", "or_escaped"]);

interface Row {
  lane: Lane;
  y: number;
}

/**
 * A git graph: `main` on top and one lane per worktree branching off it, colored by its
 * lifecycle (setup → working → review → CI → merge → archive) and marked where things
 * happened (conflicts, clobbered edits, risky commands, bugs). Below: the one human who
 * reviews every diff, the coordinator (asleep until `worker_done`, or polling), and disk.
 */
export class OrcaGraphView {
  private sim: OrcaSimulation | null = null;
  private rows: Row[] = [];
  private coordBox: { x: number; y: number; w: number; h: number } | null = null;
  private flashes = new Map<number, number>();
  private seenEvents = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** `lane-<id>`, `coordinator` or null for a click at client coordinates. */
  hitTest(clientX: number, clientY: number): string | null {
    const r = this.canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    const b = this.coordBox;
    if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return "coordinator";
    const rowH = this.rows.length > 1 ? this.rows[1].y - this.rows[0].y : 40;
    for (const row of this.rows) if (Math.abs(y - row.y) < rowH / 2) return `lane-${row.lane.id}`;
    return null;
  }

  draw(sim: OrcaSimulation, selectedId: string, now: number): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    ctx.clearRect(0, 0, w, h);
    if (sim !== this.sim) {
      this.sim = sim;
      this.flashes.clear();
      this.seenEvents = sim.events.length;
    }
    this.collect(sim, now);

    const tMax = Math.max(sim.cfg.scenario.challenge.maxTime, sim.t + 30);
    const x0 = LABEL_W;
    const x1 = w - STATUS_W;
    const X = (s: number) => x0 + (s / tMax) * (x1 - x0);
    const n = sim.lanes.length;
    const rowH = Math.max(18, Math.min(46, (h - TOP - BOTTOM) / Math.max(1, n)));
    this.rows = sim.lanes.map((lane, i) => ({ lane, y: TOP + rowH * (i + 0.5) }));

    ctx.font = "11px ui-monospace, monospace";
    ctx.textBaseline = "middle";

    // Time grid.
    ctx.textAlign = "center";
    const step = niceStep(tMax / 6);
    for (let s = 0; s <= tMax; s += step) {
      ctx.strokeStyle = "#1b1f26";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(X(s), MAIN_Y - 8);
      ctx.lineTo(X(s), TOP + rowH * n);
      ctx.stroke();
      ctx.fillStyle = UI.muted;
      ctx.fillText(`${s}s`, X(s), 14);
    }
    ctx.strokeStyle = withAlpha("#ffffff", 0.25);
    ctx.beginPath();
    ctx.moveTo(X(sim.t), MAIN_Y - 10);
    ctx.lineTo(X(sim.t), TOP + rowH * n);
    ctx.stroke();

    // main.
    ctx.strokeStyle = "#868e96";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x0, MAIN_Y);
    ctx.lineTo(X(sim.t), MAIN_Y);
    ctx.stroke();
    ctx.fillStyle = UI.text;
    ctx.textAlign = "left";
    ctx.fillText(`⎇ main · ${sim.main.size} ${t("og.files")}`, 10, MAIN_Y);

    // One folder for everyone: draw the box they all share.
    if (sim.cfg.orca.isolation === "shared" && n) {
      ctx.strokeStyle = withAlpha(UI.bad, 0.6);
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      ctx.strokeRect(4, TOP - 4, w - 8, rowH * n + 8);
      ctx.setLineDash([]);
      ctx.fillStyle = UI.bad;
      ctx.textAlign = "right";
      ctx.fillText(t("og.sharedFolder"), w - 10, TOP - 12);
    }

    for (const row of this.rows) this.drawLane(ctx, sim, row, X, rowH, selectedId === `lane-${row.lane.id}`, now, w);
    this.drawGlyphs(ctx, sim, X);
    this.drawBottom(ctx, sim, w, h, selectedId === "coordinator", now);
  }

  private collect(sim: OrcaSimulation, now: number): void {
    const ev = sim.events;
    if (ev.length < this.seenEvents) this.seenEvents = 0;
    for (let i = this.seenEvents; i < ev.length; i++) {
      if (!FLASHERS.has(ev[i].code)) continue;
      const lane = sim.lanes.find((l) => l.name === ev[i].params.lane);
      if (lane) this.flashes.set(lane.id, now);
    }
    this.seenEvents = ev.length;
  }

  private drawLane(ctx: CanvasRenderingContext2D, sim: OrcaSimulation, row: Row, X: (s: number) => number, rowH: number, selected: boolean, now: number, w: number): void {
    const { lane, y } = row;
    const flash = this.flashes.get(lane.id);
    if (flash !== undefined && now - flash < FLASH_MS) {
      ctx.fillStyle = withAlpha(UI.bad, 0.25 * (1 - (now - flash) / FLASH_MS));
      ctx.fillRect(0, y - rowH / 2 + 1, w, rowH - 2);
    }
    if (selected) {
      ctx.fillStyle = "#1f242c";
      ctx.fillRect(0, y - rowH / 2 + 1, w, rowH - 2);
    }
    const faded = lane.status === "archived" || lane.status === "failed";
    ctx.globalAlpha = faded ? 0.55 : 1;

    // Label.
    ctx.textAlign = "left";
    ctx.fillStyle = UI.text;
    ctx.fillText(`⎇ ${lane.name}`, 10, y - (rowH > 26 ? 6 : 0));
    if (rowH > 26) {
      ctx.fillStyle = UI.muted;
      ctx.fillText(`${lane.model.short}${lane.rounds ? ` · ↻${lane.rounds}` : ""}`, 22, y + 8);
    }

    const created = lane.history.find((hh) => hh.event === "create");
    if (created) {
      // Branch off main.
      const bx = X(created.t);
      ctx.strokeStyle = "#5c636e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx, MAIN_Y);
      ctx.bezierCurveTo(bx, (MAIN_Y + y) / 2, bx, y, bx + 8, y);
      ctx.stroke();

      // Lifecycle segments.
      const bar = Math.min(10, rowH * 0.3);
      lane.history.forEach((hh, i) => {
        const end = lane.history[i + 1]?.t ?? (faded ? hh.t : sim.t);
        if (hh.to === "archived" || hh.to === "failed") return;
        ctx.fillStyle = LANE_COLORS[hh.to];
        ctx.fillRect(X(hh.t), y - bar / 2, Math.max(2, X(end) - X(hh.t)), bar);
      });

      // Merges back into main; commits as dots.
      for (const hh of lane.history) {
        if (hh.event === "merge") {
          const mx = X(hh.t);
          ctx.strokeStyle = LANE_COLORS.merged;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mx, y);
          ctx.bezierCurveTo(mx + 10, y, mx + 10, MAIN_Y, mx + 18, MAIN_Y);
          ctx.stroke();
          ctx.fillStyle = LANE_COLORS.merged;
          ctx.beginPath();
          ctx.arc(mx + 18, MAIN_Y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        if (hh.event === "submit" || hh.event === "report") {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(X(hh.t), y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Head: the live agent, pulsing in its FSM color.
      const agent = sim.laneAgent(lane);
      if (agent && !faded) {
        const pulse = 4 + 1.5 * Math.sin(now / 140);
        ctx.fillStyle = STATE_COLORS[agent.state];
        ctx.beginPath();
        ctx.arc(X(sim.t), y, pulse, 0, Math.PI * 2);
        ctx.fill();
        if (agent.waitingApproval) {
          ctx.fillStyle = UI.warn;
          ctx.textAlign = "center";
          ctx.fillText("✋", X(sim.t), y - 13);
        }
      }
    }

    // Status column.
    ctx.textAlign = "left";
    ctx.fillStyle = LANE_COLORS[lane.status];
    ctx.fillRect(w - STATUS_W + 10, y - 5, 10, 10);
    ctx.fillStyle = UI.text;
    const agent = sim.laneAgent(lane);
    ctx.fillText(t(`lane.${lane.status}`), w - STATUS_W + 26, y - (agent && rowH > 26 ? 6 : 0));
    if (agent && rowH > 26) {
      ctx.fillStyle = STATE_COLORS[agent.state];
      ctx.fillText(t(`state.${agent.state}`), w - STATUS_W + 26, y + 8);
    }
    ctx.globalAlpha = 1;
  }

  private drawGlyphs(ctx: CanvasRenderingContext2D, sim: OrcaSimulation, X: (s: number) => number): void {
    ctx.font = "12px ui-monospace, monospace";
    ctx.textAlign = "center";
    for (const e of sim.events) {
      const g = GLYPHS[e.code];
      if (!g) continue;
      const row = this.rows.find((r) => r.lane.name === e.params.lane);
      if (!row) continue;
      ctx.fillStyle = g.color;
      ctx.fillText(g.glyph, X(e.t), row.y - 12);
    }
    ctx.font = "11px ui-monospace, monospace";
  }

  private drawBottom(ctx: CanvasRenderingContext2D, sim: OrcaSimulation, w: number, h: number, coordSelected: boolean, now: number): void {
    // Leave room under the boxes for the stage hint.
    const y = h - BOTTOM + 8;
    const boxH = 54;
    let x = 10;

    // The human reviewer.
    const rv = sim.reviewer;
    const rw = Math.min(300, w * 0.36);
    ctx.fillStyle = "#1a1e24";
    ctx.fillRect(x, y, rw, boxH);
    ctx.strokeStyle = rv.current ? UI.warn : UI.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, rw, boxH);
    ctx.textAlign = "left";
    ctx.fillStyle = UI.text;
    ctx.fillText(`👤 ${t("og.human")} · ${t(`og.review.${sim.cfg.orca.review}`)}`, x + 8, y + 12);
    ctx.fillStyle = UI.muted;
    const doing = rv.current
      ? rv.current.kind === "approval"
        ? t("og.doing.approval")
        : rv.current.kind === "compare"
          ? t("og.doing.compare", { n: rv.current.laneIds.length })
          : t(`og.doing.${rv.current.kind}`, { lane: sim.lanes[rv.current.laneId]?.name ?? "" })
      : t("og.idle");
    ctx.fillText(doing, x + 8, y + 28);
    // Queue of waiting items.
    for (let i = 0; i < Math.min(14, rv.queue.length); i++) {
      ctx.fillStyle = rv.queue[i].kind === "approval" ? UI.warn : rv.queue[i].kind === "resolve" ? UI.bad : "#fcc41999";
      ctx.fillRect(x + 8 + i * 12, y + 38, 9, 7);
    }
    if (rv.queue.length) {
      ctx.fillStyle = UI.muted;
      ctx.fillText(t("og.queue", { n: rv.queue.length }), x + 16 + Math.min(14, rv.queue.length) * 12, y + 42);
    }
    x += rw + 10;

    // Coordinator.
    this.coordBox = null;
    const c = sim.coordinator;
    if (c) {
      const cw = Math.min(240, w * 0.28);
      this.coordBox = { x, y, w: cw, h: boxH };
      ctx.fillStyle = coordSelected ? "#262b33" : "#1a1e24";
      ctx.fillRect(x, y, cw, boxH);
      ctx.strokeStyle = STATE_COLORS[c.state];
      ctx.lineWidth = coordSelected ? 2 : 1;
      ctx.strokeRect(x, y, cw, boxH);
      ctx.fillStyle = UI.text;
      ctx.fillText(`◆ ${t("og.coordinator")} · ${t(`state.${c.state}`)}`, x + 8, y + 12);
      const asleep = c.state === "waiting" && sim.cfg.orca.coordinator === "event";
      ctx.fillStyle = UI.muted;
      ctx.fillText(t(sim.cfg.orca.coordinator === "event" ? "og.event" : "og.polling"), x + 8, y + 28);
      if (asleep && !TERMINAL.has(c.state)) {
        for (let i = 0; i < 3; i++) {
          const k = ((now / 900 + i / 3) % 1);
          ctx.fillStyle = withAlpha("#748ffc", 1 - k);
          ctx.font = `${10 + i * 2}px ui-monospace, monospace`;
          ctx.fillText("z", x + cw - 40 + i * 9, y + 30 - k * 18);
        }
        ctx.font = "11px ui-monospace, monospace";
      } else if (sim.cfg.orca.coordinator === "polling" && !TERMINAL.has(c.state)) {
        ctx.fillStyle = Math.sin(now / 200) > 0 ? UI.warn : UI.muted;
        ctx.fillText("👁", x + cw - 26, y + 24);
      }
      ctx.fillStyle = UI.muted;
      ctx.fillText(`${(c.tokensIn / 1000).toFixed(0)}k ${t("og.tokensRead")}`, x + 8, y + 42);
      x += cw + 10;
    }

    // Disk.
    const tt = sim.totals();
    const dw = Math.min(200, w - x - 10);
    if (dw > 80) {
      ctx.fillStyle = UI.text;
      ctx.fillText(`💾 ${t("og.disk")}`, x, y + 12);
      const peak = Math.max(1, tt.diskPeakMb, 1_500);
      ctx.fillStyle = "#1a1e24";
      ctx.fillRect(x, y + 22, dw, 9);
      ctx.fillStyle = tt.diskMb > 1_200 ? UI.warn : UI.ok;
      ctx.fillRect(x, y + 22, (tt.diskMb / peak) * dw, 9);
      ctx.fillStyle = UI.muted;
      ctx.fillText(`${(tt.diskMb / 1000).toFixed(2)} GB · ${t("og.peak")} ${(tt.diskPeakMb / 1000).toFixed(2)} GB`, x, y + 42);
    }
  }
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  for (const k of [1, 2, 5, 10]) if (k * p >= raw) return k * p;
  return 10 * p;
}
