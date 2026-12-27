import { STATES, TRANSITIONS, type AgentState } from "../domain/fsm";

/** What the diagram needs from an agent: works for solo agents, fleet task agents and Citripio. */
export interface FsmSubject<S extends string = AgentState> {
  id: string;
  state: S;
  transitions: Record<string, number>;
  lastTransition: { from: S; event: string; to: S; t: number } | null;
}

/** A state machine to draw. */
export interface FsmDiagram<S extends string> {
  states: readonly S[];
  /** "*" edges and side exits are drawn only once taken. */
  transitions: readonly { from: S | "*"; event: string; to: S; side?: true }[];
  /** Normalized position of each state. */
  pos: Record<S, readonly [number, number]>;
  colors: Record<S, string>;
  /** Prefix of the translation keys. */
  labels: string;
}
import { t } from "./i18n";
import { fitCanvas, STATE_COLORS, UI, withAlpha } from "./theme";

/** Normalized positions of each FSM state in the diagram. */
const POS: Record<AgentState, [number, number]> = {
  idle: [0.1, 0.1],
  planning: [0.3, 0.38],
  tool_call: [0.62, 0.1],
  observing: [0.88, 0.32],
  looping: [0.88, 0.64],
  compacting: [0.62, 0.42],
  delegating: [0.1, 0.66],
  waiting: [0.36, 0.7],
  verifying: [0.6, 0.78],
  done: [0.38, 0.95],
  failed: [0.84, 0.95],
};

const AGENT_DIAGRAM: FsmDiagram<AgentState> = { states: STATES.map((s) => s.id), transitions: TRANSITIONS, pos: POS, colors: STATE_COLORS, labels: "state" };

const NODE_W = 84;
const NODE_H = 24;
const HIGHLIGHT_MS = 1400;

/** Live diagram of a state machine: current state glows, edges thicken with use. */
export class FsmView<S extends string = AgentState> {
  private lastSeen = new Map<string, { key: string; start: number }>();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly diagram: FsmDiagram<S> = AGENT_DIAGRAM as unknown as FsmDiagram<S>) {}

  reset(): void {
    this.lastSeen.clear();
  }

  draw(agent: FsmSubject<S>, now: number): void {
    const { states, transitions, pos, colors, labels } = this.diagram;
    const { ctx, w, h } = fitCanvas(this.canvas);
    ctx.clearRect(0, 0, w, h);
    const pad = { x: NODE_W / 2 + 6, y: NODE_H / 2 + 6 };
    const at = (s: S) => ({ x: pad.x + pos[s][0] * (w - pad.x * 2), y: pad.y + pos[s][1] * (h - pad.y * 2) });

    let highlightKey: string | null = null;
    if (agent.lastTransition) {
      const lt = agent.lastTransition;
      const key = `${lt.from}|${lt.event}|${lt.to}`;
      const seen = this.lastSeen.get(agent.id);
      const stamp = `${key}@${lt.t}`;
      if (!seen || seen.key !== stamp) this.lastSeen.set(agent.id, { key: stamp, start: now });
      const s = this.lastSeen.get(agent.id)!;
      if (now - s.start < HIGHLIGHT_MS) highlightKey = key;
    }

    // Edges: declared transitions + wildcard transitions this agent actually took.
    const edges: { from: S; to: S; key: string; count: number; event: string }[] = [];
    for (const t of transitions) {
      if (t.from === "*") {
        for (const [key, count] of Object.entries(agent.transitions)) {
          const [from, event, to] = key.split("|") as [S, string, S];
          if (event === t.event && to === t.to) edges.push({ from, to, key, count, event });
        }
        continue;
      }
      const key = `${t.from}|${t.event}|${t.to}`;
      if (t.side && !agent.transitions[key]) continue;
      edges.push({ from: t.from, to: t.to, key, count: agent.transitions[key] ?? 0, event: t.event });
    }

    for (const e of edges) {
      const a = at(e.from);
      const b = at(e.to);
      const hot = e.key === highlightKey;
      const used = e.count > 0;
      const color = hot ? "#ffffff" : used ? withAlpha(colors[e.to], 0.75) : "#2c323b";
      const width = hot ? 3 : used ? Math.min(5, 1 + Math.log2(1 + e.count)) : 1;
      if (e.from === e.to) {
        drawSelfLoop(ctx, a, color, width);
        if (used) label(ctx, `${e.count}`, a.x + NODE_W / 2 + 14, a.y - 18, color);
        continue;
      }
      const mid = drawCurve(ctx, a, b, color, width);
      if (used) label(ctx, `${e.count}`, mid.x, mid.y, hot ? "#ffffff" : UI.muted);
    }

    // Nodes
    const visited = new Set<string>([agent.state]);
    for (const key of Object.keys(agent.transitions)) {
      const [from, , to] = key.split("|");
      visited.add(from);
      visited.add(to);
    }
    for (const s of states) {
      const p = at(s);
      const current = s === agent.state;
      const color = colors[s];
      ctx.fillStyle = current ? withAlpha(color, 0.9) : visited.has(s) ? withAlpha(color, 0.16) : "#161a20";
      ctx.strokeStyle = current ? "#ffffff" : visited.has(s) ? color : "#2c323b";
      ctx.lineWidth = current ? 2 : 1;
      if (current) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 16 + 6 * Math.sin(now / 160);
      }
      roundRect(ctx, p.x - NODE_W / 2, p.y - NODE_H / 2, NODE_W, NODE_H, 7);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = current ? "#0d0f13" : visited.has(s) ? UI.text : UI.muted;
      ctx.font = `${current ? 700 : 500} 11px ui-sans-serif, system-ui`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t(`${labels}.${s}`), p.x, p.y + 0.5);
      ctx.textBaseline = "alphabetic";
    }

    if (agent.lastTransition) {
      const lt = agent.lastTransition;
      ctx.fillStyle = UI.muted;
      ctx.font = "11px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.fillText(`${t("fsm.last")}: ${lt.from} --${lt.event}--> ${lt.to}`, 6, h - 4);
    }
  }
}

function edgePoint(c: { x: number; y: number }, toward: { x: number; y: number }) {
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  const sx = Math.abs(dx) / (NODE_W / 2);
  const sy = Math.abs(dy) / (NODE_H / 2);
  const s = Math.max(sx, sy) || 1;
  return { x: c.x + dx / s, y: c.y + dy / s };
}

function drawCurve(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, color: string, width: number) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = Math.min(26, len * 0.18);
  const cx = mx - (dy / len) * bend;
  const cy = my + (dx / len) * bend;
  const start = edgePoint(a, { x: cx, y: cy });
  const end = edgePoint(b, { x: cx, y: cy });
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.quadraticCurveTo(cx, cy, end.x, end.y);
  ctx.stroke();
  const ang = Math.atan2(end.y - cy, end.x - cx);
  const size = 5 + width;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(end.x, end.y);
  ctx.lineTo(end.x - size * Math.cos(ang - 0.45), end.y - size * Math.sin(ang - 0.45));
  ctx.lineTo(end.x - size * Math.cos(ang + 0.45), end.y - size * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
  return { x: 0.25 * start.x + 0.5 * cx + 0.25 * end.x, y: 0.25 * start.y + 0.5 * cy + 0.25 * end.y };
}

function drawSelfLoop(ctx: CanvasRenderingContext2D, p: { x: number; y: number }, color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(p.x + NODE_W / 2, p.y - NODE_H / 2, 10, Math.PI * 0.5, Math.PI * 2.1);
  ctx.stroke();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  ctx.font = "10px ui-monospace, monospace";
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = "#0d0f13";
  ctx.fillRect(x - tw / 2 - 3, y - 7, tw + 6, 13);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.fillText(text, x, y + 3);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
