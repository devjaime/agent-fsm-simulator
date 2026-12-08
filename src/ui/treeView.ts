import { fmtK, type Agent, type Simulation } from "../domain/engine";
import { TERMINAL } from "../domain/fsm";
import { t } from "./i18n";
import { fillColor, fitCanvas, STATE_COLORS, UI, withAlpha } from "./theme";

interface NodePos {
  x: number;
  y: number;
  r: number;
}

interface LivePacket {
  from: string;
  to: string;
  color: string;
  start: number;
}

const PACKET_MS = 900;
const FLASH_MS = 700;

/** Renders the orchestrator → subagent tree with context rings and message packets. */
export class TreeView {
  private positions = new Map<string, NodePos>();
  private packets: LivePacket[] = [];
  private flashes: { agentId: string; color: string; start: number }[] = [];
  private fxSeen = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  reset(): void {
    this.packets = [];
    this.flashes = [];
    this.fxSeen = 0;
    this.positions.clear();
  }

  hitTest(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (const [id, p] of this.positions) {
      if (Math.hypot(p.x - x, p.y - y) <= p.r + 8) return id;
    }
    return null;
  }

  draw(sim: Simulation, selectedId: string, now: number): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    ctx.clearRect(0, 0, w, h);
    this.consumeFx(sim, now);
    this.layout(sim, w, h);
    const root = sim.root;
    const threshold = sim.cfg.settings.autoCompact ? sim.cfg.settings.compactThreshold : 1;

    // Edges
    for (const id of root.children) {
      const c = sim.agent(id);
      const a = this.positions.get(root.id);
      const b = this.positions.get(id);
      if (!c || !a || !b) continue;
      const active = !TERMINAL.has(c.state);
      ctx.strokeStyle = active ? "#3b4250" : withAlpha(c.state === "done" ? UI.ok : UI.bad, 0.25);
      ctx.lineWidth = active ? 2 : 1;
      ctx.setLineDash(active ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + a.r);
      ctx.bezierCurveTo(a.x, (a.y + b.y) / 2, b.x, (a.y + b.y) / 2, b.x, b.y - b.r);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Packets (briefs down, summaries up)
    this.packets = this.packets.filter((p) => now - p.start < PACKET_MS);
    for (const p of this.packets) {
      const a = this.positions.get(p.from);
      const b = this.positions.get(p.to);
      if (!a || !b) continue;
      const k = (now - p.start) / PACKET_MS;
      const pt = bezierPoint(a, b, k);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Nodes
    for (const a of sim.agents) {
      const p = this.positions.get(a.id);
      if (!p) continue;
      this.drawNode(ctx, sim, a, p, a.id === selectedId, threshold, now);
    }

    this.flashes = this.flashes.filter((f) => now - f.start < FLASH_MS);
    for (const f of this.flashes) {
      const p = this.positions.get(f.agentId);
      if (!p) continue;
      const k = (now - f.start) / FLASH_MS;
      ctx.strokeStyle = withAlpha(f.color, 1 - k);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 6 + k * 22, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (root.children.length === 0) {
      ctx.fillStyle = UI.muted;
      ctx.font = "12px ui-sans-serif, system-ui";
      ctx.textAlign = "center";
      ctx.fillText(
        sim.cfg.settings.delegation === "never" ? t("tree.noDelegation") : t("tree.noSubs"),
        w / 2, Math.min(h - 20, 230),
      );
    }
  }

  private consumeFx(sim: Simulation, now: number): void {
    for (; this.fxSeen < sim.fx.length; this.fxSeen++) {
      const f = sim.fx[this.fxSeen];
      if (f.kind === "packet") this.packets.push({ from: f.from, to: f.to, color: f.color, start: now });
      else this.flashes.push({ agentId: f.agentId, color: f.color, start: now });
    }
  }

  private layout(sim: Simulation, w: number, h: number): void {
    const root = sim.root;
    const rootR = 46;
    this.positions.set(root.id, { x: w / 2, y: 78, r: rootR });
    const n = root.children.length;
    if (n === 0) return;
    const r = n <= 6 ? 34 : n <= 12 ? 28 : n <= 24 ? 22 : 17;
    const cell = r * 2 + 44;
    const cols = Math.max(1, Math.min(n, Math.floor((w - 20) / cell)));
    const rowH = r * 2 + 58;
    const top = 78 + rootR + 70 + r;
    const rows = Math.ceil(n / cols);
    const avail = Math.max(rowH, (h - top - r - 26) / Math.max(1, rows - 1 || 1));
    const step = rows > 1 ? Math.min(rowH, avail) : rowH;
    root.children.forEach((id, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, n - row * cols);
      const col = i % cols;
      const x = w / 2 + (col - (inRow - 1) / 2) * cell;
      this.positions.set(id, { x, y: top + row * step, r });
    });
  }

  private drawNode(ctx: CanvasRenderingContext2D, sim: Simulation, a: Agent, p: NodePos, selected: boolean, threshold: number, now: number): void {
    const color = STATE_COLORS[a.state];
    const fill = sim.fill(a);
    const terminal = TERMINAL.has(a.state);
    ctx.globalAlpha = terminal && a.role === "subagent" ? 0.55 : 1;

    if (selected) {
      ctx.strokeStyle = withAlpha("#ffffff", 0.5);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Context ring
    const ringW = Math.max(5, p.r * 0.16);
    ctx.lineWidth = ringW;
    ctx.strokeStyle = "#262b33";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.stroke();
    const pulse = a.state === "compacting" ? 0.5 + 0.5 * Math.sin(now / 90) : 1;
    ctx.strokeStyle = withAlpha(fillColor(fill, threshold), pulse);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, fill) * Math.PI * 2);
    ctx.stroke();
    if (threshold < 1) {
      const ang = -Math.PI / 2 + threshold * Math.PI * 2;
      ctx.strokeStyle = "#da77f2";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(ang) * (p.r - ringW), p.y + Math.sin(ang) * (p.r - ringW));
      ctx.lineTo(p.x + Math.cos(ang) * (p.r + ringW), p.y + Math.sin(ang) * (p.r + ringW));
      ctx.stroke();
    }

    // Body
    ctx.fillStyle = "#171b21";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    if (!terminal) {
      ctx.shadowColor = color;
      ctx.shadowBlur = selected ? 18 : 8;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r - ringW, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (a.state === "looping") {
      const ang = (now / 220) % (Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + ringW + 4, ang, ang + Math.PI * 1.3);
      ctx.stroke();
      const tip = ang + Math.PI * 1.3;
      const tx = p.x + Math.cos(tip) * (p.r + ringW + 4);
      const ty = p.y + Math.sin(tip) * (p.r + ringW + 4);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tx, ty, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Text
    ctx.textAlign = "center";
    ctx.fillStyle = UI.text;
    const big = p.r >= 28;
    ctx.font = `600 ${big ? 12 : 10}px ui-sans-serif, system-ui`;
    ctx.fillText(a.role === "orchestrator" ? "main" : a.name, p.x, p.y - (big ? 8 : 4));
    ctx.fillStyle = color;
    ctx.font = `${big ? 11 : 9}px ui-sans-serif, system-ui`;
    ctx.fillText(t(`state.${a.state}`), p.x, p.y + (big ? 6 : 7));
    if (big) {
      ctx.fillStyle = UI.muted;
      ctx.font = "10px ui-monospace, monospace";
      ctx.fillText(`${fmtK(sim.ctx(a))}/${fmtK(a.model.contextWindow)}`, p.x, p.y + 20);
    }

    // Under-label: model + work bar
    ctx.fillStyle = UI.muted;
    ctx.font = "10px ui-sans-serif, system-ui";
    ctx.fillText(a.model.short, p.x, p.y + p.r + 16);
    const bw = Math.max(30, p.r * 1.4);
    const bx = p.x - bw / 2;
    const by = p.y + p.r + 22;
    ctx.fillStyle = "#262b33";
    ctx.fillRect(bx, by, bw, 4);
    ctx.fillStyle = a.state === "failed" ? UI.bad : UI.ok;
    ctx.fillRect(bx, by, bw * Math.min(1, a.workDone / Math.max(1, a.workTotal)), 4);
    if (a.workAssigned > 0) {
      ctx.fillStyle = withAlpha("#748ffc", 0.7);
      ctx.fillRect(bx + bw * (a.workDone / a.workTotal), by, bw * (a.workAssigned / a.workTotal), 4);
    }

    if (a.state === "done" || a.state === "failed") {
      ctx.fillStyle = a.state === "done" ? UI.ok : UI.bad;
      ctx.beginPath();
      ctx.arc(p.x + p.r * 0.72, p.y - p.r * 0.72, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0d0f13";
      ctx.font = "bold 10px ui-sans-serif";
      ctx.fillText(a.state === "done" ? "✓" : "✕", p.x + p.r * 0.72, p.y - p.r * 0.72 + 3.5);
    }
    ctx.globalAlpha = 1;
  }
}

function bezierPoint(a: NodePos, b: NodePos, k: number): { x: number; y: number } {
  const down = b.y > a.y;
  const p0 = { x: a.x, y: a.y + (down ? a.r : -a.r) };
  const p3 = { x: b.x, y: b.y + (down ? -b.r : b.r) };
  const midY = (p0.y + p3.y) / 2;
  const p1 = { x: p0.x, y: midY };
  const p2 = { x: p3.x, y: midY };
  const u = 1 - k;
  return {
    x: u * u * u * p0.x + 3 * u * u * k * p1.x + 3 * u * k * k * p2.x + k * k * k * p3.x,
    y: u * u * u * p0.y + 3 * u * u * k * p1.y + 3 * u * k * k * p2.y + k * k * k * p3.y,
  };
}
