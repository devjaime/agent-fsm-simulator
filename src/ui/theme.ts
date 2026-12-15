import type { TaskStatus } from "../domain/fleet";
import type { LaneStatus } from "../domain/orca";
import type { AgentState } from "../domain/fsm";

export const STATE_COLORS: Record<AgentState, string> = {
  idle: "#868e96",
  planning: "#4dabf7",
  tool_call: "#ffd43b",
  observing: "#ffa94d",
  delegating: "#9775fa",
  waiting: "#748ffc",
  compacting: "#da77f2",
  verifying: "#38d9a9",
  looping: "#ff6b35",
  done: "#51cf66",
  failed: "#ff4d6d",
};

export const AGENT_PALETTE = ["#4dabf7", "#ffa94d", "#9775fa", "#38d9a9", "#f783ac", "#ffd43b", "#69db7c", "#66d9e8"];

export const UI = {
  bg: "#0d0f13",
  panel: "#14171c",
  line: "#2a2f37",
  text: "#e9ecef",
  muted: "#8b949e",
  ok: "#51cf66",
  warn: "#fcc419",
  bad: "#ff6b6b",
};

export function fillColor(fill: number, threshold: number): string {
  if (fill >= 1) return "#ff2d55";
  if (fill >= threshold) return UI.bad;
  if (fill >= 0.5) return UI.warn;
  return UI.ok;
}

/** Resize a canvas to its CSS box at device pixel ratio and return a ready 2D context. */
export function fitCanvas(c: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } {
  const dpr = window.devicePixelRatio || 1;
  const r = c.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const ctx = c.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: r.width, h: r.height };
}

export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Task-table row colors (a claimed row is drawn with its agent's state color instead). */
export const TASK_COLORS: Record<TaskStatus, string> = {
  pending: "#3b424c",
  claimed: "#4dabf7",
  checking: "#66d9e8",
  merged: "#51cf66",
  reverted: "#ff922b",
  dead: "#ff4d6d",
};

/** Worktree lifecycle colors (Orca mode). */
export const LANE_COLORS: Record<LaneStatus, string> = {
  queued: "#3b424c",
  creating: "#868e96",
  setup: "#adb5bd",
  working: "#4dabf7",
  review: "#fcc419",
  ci: "#66d9e8",
  merging: "#38d9a9",
  conflict: "#ff4d6d",
  merged: "#51cf66",
  reported: "#69db7c",
  archived: "#495057",
  failed: "#ff4d6d",
};
