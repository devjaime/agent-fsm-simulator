import { useRef } from "react";
import type { CoreAgent } from "../../../domain/agentcore";
import type { ModeBenchRow } from "../../../domain/benchmark";
import { fmtK, pct } from "../../../domain/engine";
import { STATE_COLORS } from "../../../ui/theme";
import { failText, money } from "../../format";
import { useI18n } from "../../i18n";
import { useAnimationFrame } from "../../useAnimationFrame";
import { SpecsTag } from "../common/controls";
import { LoopStrip } from "../common/LoopStrip";

export function Chip({ label, value, extra, warn }: { label: string; value: string | number; extra?: string; warn?: boolean }) {
  return (
    <div className="chip">
      <span>{label}</span>
      <b className={warn ? "warn" : ""}>{value}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}

export function ProgressChip({ value }: { value: number }) {
  const { t } = useI18n();
  return (
    <div className="chip grow">
      <span>{t("stat.progress")}</span>
      <div className="bar">
        <div style={{ width: `${value * 100}%` }} />
      </div>
      <b>{pct(value)}</b>
    </div>
  );
}

export function Metric({ label, value, extra }: { label: string; value: string; extra?: string }) {
  return (
    <div>
      <span>{label}</span>
      <b>{value}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}

export function Cell({ label, value, extra, cls }: { label: string; value: string; extra?: string; cls?: string }) {
  return (
    <div>
      <span>{label}</span>
      <b className={cls}>{value}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}

export function Choice<V extends string>({ label, hint, value, options, onChange }: { label: string; hint: string; value: V; options: [V, string][]; onChange: (v: V) => void }) {
  return (
    <div className="ctl">
      <div className="ctl-head">
        <span>{label}</span>
      </div>
      <select value={value} onChange={(e) => onChange(e.target.value as V)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      <div className="hint">{hint}</div>
    </div>
  );
}

interface CanvasView<S> {
  draw(sim: S, selectedId: string, now: number): void;
  hitTest(clientX: number, clientY: number): string | null;
}

/** The center stage: one canvas view redrawn every frame, clicks select what they hit. */
export function CanvasStage<S>({ sim, selectedId, onSelect, make, hint }: { sim: S; selectedId: string; onSelect: (id: string) => void; make: (c: HTMLCanvasElement) => CanvasView<S>; hint: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<CanvasView<S> | null>(null);
  useAnimationFrame((now) => {
    if (!canvas.current) return;
    view.current ??= make(canvas.current);
    view.current.draw(sim, selectedId, now);
  });
  return (
    <div className="stage">
      <canvas
        id="tree"
        ref={canvas}
        onClick={(e) => {
          const id = view.current?.hitTest(e.clientX, e.clientY);
          if (id) onSelect(id);
        }}
      />
      <div className="stage-hint">{hint}</div>
    </div>
  );
}

export function ChartPanel<S>({ sim, title, draw }: { sim: S; title: string; draw: (c: HTMLCanvasElement, sim: S) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useAnimationFrame(() => canvas.current && draw(canvas.current, sim));
  return (
    <div className="chart-wrap">
      <div className="section-title">{title}</div>
      <canvas id="chart" ref={canvas} />
    </div>
  );
}

/** Context, turns, cost and tokens of any agent of the swarm or Orca modes. */
export function AgentBox({ agent: a, title, children }: { agent: CoreAgent; title: string; children?: React.ReactNode }) {
  const { t } = useI18n();
  const ctx = a.ctxBase + a.ctxHistory;
  return (
    <>
      <div className="insp-head">
        <div>
          <b>{title}</b> <span className="muted">· {a.id} · {a.model.name}</span>
        </div>
        <span className="state-chip" style={{ background: STATE_COLORS[a.state] }}>
          {t(`state.${a.state}`)}
        </span>
      </div>
      <div className="ctx-line">
        <b>{fmtK(ctx)}</b> / {fmtK(a.model.contextWindow)} tokens <span className="muted">· {pct(ctx / a.model.contextWindow)}</span>
      </div>
      {a.model.loop && <LoopStrip loop={a.model.loop} agent={a} />}
      <div className="metrics">
        {children}
        <Metric label={t("insp.turns")} value={String(a.turns)} />
        <Metric label={t("insp.cost")} value={money(a.cost)} />
        <Metric label={t("insp.inputTokens")} value={fmtK(a.tokensIn)} extra={t("stat.cached", { pct: a.tokensIn ? pct(a.cachedIn / a.tokensIn) : "0%" })} />
        <Metric label={t("insp.compLoops")} value={`${a.compactions} · ${a.loops}`} />
      </div>
      {a.failReason && <div className="fail-reason">✕ {failText(a.failReason)}</div>}
      <p className="muted small">{t(`state.${a.state}.desc`)}</p>
    </>
  );
}

export function BigStars({ on }: { on: [boolean, boolean, boolean] }) {
  return (
    <div className="big-stars">
      {on.map((v, i) => (
        <span key={i} className={v ? "on" : ""}>
          ★
        </span>
      ))}
    </div>
  );
}

/** Benchmark of every model on the swarm or Orca mission, same harness. */
export function ModeBenchView({ title, scoreLabel, scoreGoal, maxCost, rows, progress, onClose }: { title: string; scoreLabel: string; scoreGoal: number; maxCost: number; rows: ModeBenchRow[]; progress: string; onClose: () => void }) {
  const { t } = useI18n();
  const sorted = [...rows].sort((a, b) => b.avgStars - a.avgStars || a.avgCost - b.avgCost);
  return (
    <>
      <h2>{t("bench.title", { s: title })}</h2>
      <p className="muted small">
        {t("bench.desc", { n: rows[0]?.runs ?? 0 })} {progress} {t("bench.note")}
      </p>
      <div className="table-wrap">
        <table className="bench">
          <thead>
            <tr>
              <th>{t("bench.model")}</th>
              <th>{t("bench.success")}</th>
              <th>{t("mbench.stars")}</th>
              <th>{scoreLabel}</th>
              <th>{t("bench.cost")}</th>
              <th>{t("bench.time")}</th>
              <th>{t("bench.fail")}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.model.id}>
                <td>
                  {r.model.name} {r.model.specs !== "official" && <SpecsTag specs={r.model.specs} label={t(`specs.${r.model.specs}`)} />}
                </td>
                <td>
                  <div className="cell-bar">
                    <div style={{ width: `${r.successRate * 100}%` }} />
                    <span>{pct(r.successRate)}</span>
                  </div>
                </td>
                <td>{r.avgStars.toFixed(1)} ★</td>
                <td className={r.avgScore >= scoreGoal ? "good" : "bad"}>{pct(r.avgScore)}</td>
                <td className={r.avgCost <= maxCost ? "good" : "bad"}>{money(r.avgCost)}</td>
                <td>{r.avgTime.toFixed(0)}s</td>
                <td className="muted small">
                  {Object.entries(r.failures)
                    .map(([k, v]) => `${t(`short.${k}`)} ${v}`)
                    .join(", ") || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="modal-actions">
        <button className="primary" onClick={onClose}>
          {t("out.close")}
        </button>
      </div>
    </>
  );
}
