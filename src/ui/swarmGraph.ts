import { TERMINAL } from "../domain/fsm";
import type { ChatKind, SurfaceNode, SwarmAgent, SwarmSimulation } from "../domain/swarm";
import { t } from "./i18n";
import { AGENT_PALETTE, fitCanvas, STATE_COLORS, UI, withAlpha } from "./theme";

interface Pt {
  x: number;
  y: number;
}

interface Particle {
  kind: ChatKind;
  from: string;
  to: string | null;
  label: string;
  start: number;
}

interface Burst {
  node: number;
  start: number;
  color: string;
}

const PAD = 26;
const RADII = [0, 0.3, 0.66, 0.95];
const FLIGHT_MS = 1_100;
const BURST_MS = 1_400;
const MAX_PARTICLES = 60;

export const CHAT_COLORS: Record<ChatKind, string> = {
  ask: "#fcc419",
  answer: "#51cf66",
  found: "#ff6b6b",
  idea: "#9775fa",
  lead: "#ffd43b",
  depose: "#868e96",
};

/**
 * The attack surface as a radial graph (target in the middle, hosts, then endpoints, forms,
 * params and files), with the agents moving over it. Substrate claims are dashed rings,
 * found vulns burst red, blocked ones show a lock, chat messages fly between agents.
 */
export class SwarmGraphView {
  private sim: SwarmSimulation | null = null;
  private size = { w: 0, h: 0 };
  private pos = new Map<number, Pt>();
  private agentPos = new Map<string, Pt>();
  private particles: Particle[] = [];
  private bursts: Burst[] = [];
  private seenChat = 0;
  private seenFound = new Set<number>();
  private orchBox: { x: number; y: number; w: number; h: number } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** `agent:<id>`, `node-<id>`, `orchestrator` or null for a click at client coordinates. */
  hitTest(clientX: number, clientY: number): string | null {
    const sim = this.sim;
    if (!sim) return null;
    const r = this.canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    const b = this.orchBox;
    if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return "orchestrator";
    let best: string | null = null;
    let bestD = 10;
    for (const [id, p] of this.agentPos) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    if (best) return best;
    for (const [id, p] of this.pos) if (Math.hypot(p.x - x, p.y - y) < 8) return `node-${id}`;
    return null;
  }

  draw(sim: SwarmSimulation, selectedId: string, now: number): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    if (sim !== this.sim) this.resetFor(sim);
    if (w !== this.size.w || h !== this.size.h) this.layout(sim, w, h);
    ctx.clearRect(0, 0, w, h);
    this.collect(sim, now);

    // Leader areas: a soft gold halo over the nodes a leader pulls the swarm toward.
    for (const a of sim.agents) {
      if (!a.lead || TERMINAL.has(a.state)) continue;
      ctx.fillStyle = withAlpha("#ffd43b", 0.07);
      for (const id of a.lead.area) {
        const p = this.pos.get(id);
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Edges.
    ctx.lineWidth = 1;
    for (const n of sim.nodes) {
      if (n.parent === null) continue;
      const a = this.pos.get(n.id)!;
      const b = this.pos.get(n.parent)!;
      ctx.strokeStyle = sim.isKnown(n.id) ? "#323945" : withAlpha("#323945", 0.25);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
    }

    // Nodes.
    ctx.textBaseline = "middle";
    for (const n of sim.nodes) this.drawNode(ctx, sim, n, selectedId === `node-${n.id}`, now);

    // Bursts for new findings.
    this.bursts = this.bursts.filter((b) => now - b.start < BURST_MS);
    for (const b of this.bursts) {
      const p = this.pos.get(b.node);
      if (!p) continue;
      const k = (now - b.start) / BURST_MS;
      ctx.strokeStyle = withAlpha(b.color, 1 - k);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6 + k * 26, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Orchestrator and its links to the specialists.
    this.orchBox = null;
    const o = sim.orchestrator;
    if (o) this.drawOrchestrator(ctx, sim, o, selectedId === "orchestrator", now);

    // Agents.
    const live = sim.agents.filter((a) => a.role !== "orchestrator");
    live.forEach((a, i) => this.drawAgent(ctx, sim, a, i, selectedId === a.id, now));

    // Chat messages in flight.
    this.particles = this.particles.filter((p) => now - p.start < FLIGHT_MS);
    for (const p of this.particles) this.drawParticle(ctx, p, now);

    this.drawLegend(ctx, sim);
  }

  private resetFor(sim: SwarmSimulation): void {
    this.sim = sim;
    this.size = { w: 0, h: 0 };
    this.agentPos.clear();
    this.particles = [];
    this.bursts = [];
    this.seenChat = sim.chat.length;
    this.seenFound = new Set(sim.nodes.filter((n) => n.vuln?.found).map((n) => n.id));
  }

  /** Leaves get consecutive angles; a parent sits at the mean angle of its children. */
  private layout(sim: SwarmSimulation, w: number, h: number): void {
    this.size = { w, h };
    this.pos.clear();
    const leaves: number[] = [];
    const visit = (id: number) => {
      const n = sim.nodes[id];
      if (!n.children.length) leaves.push(id);
      for (const c of n.children) visit(c);
    };
    const root = sim.nodes.find((n) => n.parent === null);
    if (!root) return;
    visit(root.id);
    const angle = new Map<number, number>();
    leaves.forEach((id, i) => angle.set(id, (i / leaves.length) * Math.PI * 2 - Math.PI / 2));
    const angleOf = (id: number): number => {
      const known = angle.get(id);
      if (known !== undefined) return known;
      const kids = sim.nodes[id].children.map(angleOf);
      const a = Math.atan2(kids.reduce((s, k) => s + Math.sin(k), 0), kids.reduce((s, k) => s + Math.cos(k), 0));
      angle.set(id, a);
      return a;
    };
    const cx = w / 2;
    const cy = h / 2 + 8;
    const rx = w / 2 - PAD;
    const ry = h / 2 - PAD - 8;
    for (const n of sim.nodes) {
      const a = angleOf(n.id);
      const r = RADII[Math.min(RADII.length - 1, n.depth)];
      this.pos.set(n.id, { x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r });
    }
  }

  /** Turn new chat messages and new findings into animations. */
  private collect(sim: SwarmSimulation, now: number): void {
    if (sim.chat.length < this.seenChat) this.seenChat = 0;
    for (let i = this.seenChat; i < sim.chat.length; i++) {
      const m = sim.chat[i];
      const label = m.kind === "ask" ? `${m.art}?` : m.kind === "answer" ? `${m.art}!` : m.kind === "idea" ? "💡" : m.kind === "found" ? "!" : m.kind === "lead" ? "♛" : "↓";
      this.particles.push({ kind: m.kind, from: m.from, to: m.to, label, start: now + (i - this.seenChat) * 90 });
    }
    this.seenChat = sim.chat.length;
    if (this.particles.length > MAX_PARTICLES) this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    for (const n of sim.nodes) {
      if (!n.vuln?.found || this.seenFound.has(n.id)) continue;
      this.seenFound.add(n.id);
      this.bursts.push({ node: n.id, start: now, color: n.vuln.needs ? "#ff4d6d" : UI.bad });
    }
  }

  private drawNode(ctx: CanvasRenderingContext2D, sim: SwarmSimulation, n: SurfaceNode, selected: boolean, now: number): void {
    const p = this.pos.get(n.id)!;
    const known = sim.isKnown(n.id);
    const r = n.depth === 0 ? 10 : n.depth === 1 ? 7.5 : 4.5;
    let fill = known ? "#4a525e" : "#1c2027";
    if (n.mapped) fill = "#3d6a96";
    if (n.tested) fill = "#4dabf7";
    if (n.vuln?.found) fill = n.vuln.needs ? "#ff4d6d" : UI.bad;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    if (n.claim) {
      const owner = sim.agent(n.claim);
      ctx.strokeStyle = owner ? agentColor(sim, owner) : UI.muted;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 2]);
      ctx.lineDashOffset = -now / 60;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "center";
    if (n.vuln?.blocked && !n.vuln.found && known) {
      ctx.fillStyle = UI.warn;
      ctx.fillText("🔒", p.x + 8, p.y - 8);
    }
    if (n.leaks && n.mapped) {
      ctx.fillText("🔑", p.x - 8, p.y - 8);
    }
    if (n.depth <= 1) {
      ctx.fillStyle = known ? UI.text : UI.muted;
      ctx.fillText(n.label, p.x, p.y + r + 9);
    }
    if (selected) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawOrchestrator(ctx: CanvasRenderingContext2D, sim: SwarmSimulation, o: SwarmAgent, selected: boolean, now: number): void {
    const box = { x: 10, y: 34, w: 150, h: 34 };
    this.orchBox = box;
    const reading = o.state === "planning" || o.state === "delegating";
    for (const a of sim.agents) {
      if (a.role === "orchestrator" || TERMINAL.has(a.state)) continue;
      const p = this.agentPos.get(a.id);
      if (!p) continue;
      ctx.strokeStyle = withAlpha("#9775fa", reading ? 0.25 + 0.2 * Math.sin(now / 160) : 0.1);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(box.x + box.w / 2, box.y + box.h);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    const fill = Math.min(1.2, (o.ctxBase + o.ctxHistory) / o.model.contextWindow);
    ctx.fillStyle = selected ? "#262b33" : "#1a1e24";
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = withAlpha(fill > 0.7 ? UI.bad : fill > 0.4 ? UI.warn : UI.ok, 0.35);
    ctx.fillRect(box.x, box.y + box.h - 5, Math.min(1, fill) * box.w, 5);
    ctx.strokeStyle = STATE_COLORS[o.state];
    ctx.lineWidth = selected ? 2 : 1;
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = UI.text;
    ctx.textAlign = "left";
    ctx.font = "11px ui-monospace, monospace";
    ctx.fillText(`◆ ${t("sg.orchestrator")}`, box.x + 6, box.y + 10);
    ctx.fillStyle = UI.muted;
    ctx.fillText(`${t(`state.${o.state}`)} · ${Math.round(fill * 100)}%`, box.x + 6, box.y + 23);
  }

  private drawAgent(ctx: CanvasRenderingContext2D, sim: SwarmSimulation, a: SwarmAgent, i: number, selected: boolean, now: number): void {
    const target = this.agentTarget(a, i);
    const cur = this.agentPos.get(a.id) ?? target;
    const next = { x: cur.x + (target.x - cur.x) * 0.12, y: cur.y + (target.y - cur.y) * 0.12 };
    this.agentPos.set(a.id, next);
    const dead = TERMINAL.has(a.state);
    const pulse = a.state === "tool_call" ? 1 + 0.25 * Math.sin(now / 90) : 1;
    ctx.globalAlpha = dead ? 0.3 : 1;
    ctx.fillStyle = STATE_COLORS[a.state];
    ctx.beginPath();
    ctx.arc(next.x, next.y, 5 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = agentColor(sim, a);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(next.x, next.y, 7, 0, Math.PI * 2);
    ctx.stroke();
    if (a.lead && !dead) {
      ctx.fillStyle = "#ffd43b";
      ctx.font = "12px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText("♛", next.x, next.y - 13);
    }
    if (a.state === "waiting" && !dead) {
      ctx.fillStyle = UI.warn;
      ctx.font = "10px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText("?", next.x + 9, next.y - 9);
    }
    if (a.state === "looping" && !dead) {
      ctx.strokeStyle = STATE_COLORS.looping;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(next.x, next.y, 11, now / 150, now / 150 + Math.PI * 1.4);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (selected) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(next.x, next.y, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = UI.text;
      ctx.font = "11px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText(a.name, next.x, next.y + 19);
    }
  }

  /** On its job's node, fanned out so agents on the same node stay visible; idle ones orbit the target. */
  private agentTarget(a: SwarmAgent, i: number): Pt {
    const n = a.job ? this.pos.get(a.job.node) : null;
    const spread = (i * 2.399) % (Math.PI * 2);
    if (n) return { x: n.x + Math.cos(spread) * 9, y: n.y + Math.sin(spread) * 9 };
    const c = this.pos.get(0) ?? { x: this.size.w / 2, y: this.size.h / 2 };
    return { x: c.x + Math.cos(spread) * 30, y: c.y + Math.sin(spread) * 30 };
  }

  private drawParticle(ctx: CanvasRenderingContext2D, p: Particle, now: number): void {
    const k = (now - p.start) / FLIGHT_MS;
    if (k < 0) return;
    const from = this.agentPos.get(p.from);
    if (!from) return;
    const color = CHAT_COLORS[p.kind];
    const to = p.to ? this.agentPos.get(p.to) : null;
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "center";
    if (to) {
      const e = easeInOut(k);
      const x = from.x + (to.x - from.x) * e;
      const y = from.y + (to.y - from.y) * e - Math.sin(Math.PI * e) * 24;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(p.label, x, y - 9);
      return;
    }
    // Broadcast: a ring that spreads from the sender.
    ctx.strokeStyle = withAlpha(color, 1 - k);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(from.x, from.y, 8 + k * 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = withAlpha(color, 1 - k);
    ctx.fillText(p.label, from.x, from.y - 14 - k * 10);
  }

  private drawLegend(ctx: CanvasRenderingContext2D, sim: SwarmSimulation): void {
    const tt = sim.totals();
    ctx.font = "11px ui-monospace, monospace";
    ctx.textAlign = "left";
    const items: [string, string][] = [
      ["#4a525e", t("sg.known")],
      ["#3d6a96", t("sg.mapped")],
      ["#4dabf7", t("sg.tested")],
      [UI.bad, t("sg.found", { n: tt.found, total: tt.vulns })],
    ];
    let x = 10;
    for (const [color, label] of items) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + 4, 14, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = UI.text;
      ctx.fillText(label, x + 12, 14);
      x += ctx.measureText(label).width + 26;
    }
    ctx.fillStyle = UI.muted;
    ctx.fillText(`🔒 ${t("sg.locked")}  🔑 ${t("sg.leak")}  ♛ ${t("sg.leader")}`, x, 14);
  }
}

function agentColor(sim: SwarmSimulation, a: SwarmAgent): string {
  const i = sim.agents.indexOf(a);
  return AGENT_PALETTE[(i < 0 ? 0 : i) % AGENT_PALETTE.length];
}

function easeInOut(k: number): number {
  return k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
}
