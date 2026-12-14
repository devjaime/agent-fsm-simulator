import type { ReactNode } from "react";
import type { BenchRow } from "../../../domain/benchmark";
import { fmtK, grade, pct, type Simulation } from "../../../domain/engine";
import type { Scenario } from "../../../domain/scenarios";
import { scText } from "../../../ui/i18n";
import { failText, money } from "../../format";
import { useI18n } from "../../i18n";
import { Html, SpecsTag } from "../common/controls";

export function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card">{children}</div>
    </div>
  );
}

export type OutcomeAction = "retry" | "reseed" | "bench" | "close";

export function OutcomeView({ sim, onAction }: { sim: Simulation; onAction: (a: OutcomeAction) => void }) {
  const { t } = useI18n();
  const g = grade(sim);
  const tt = sim.totals();
  const sc = sim.cfg.scenario;
  const ok = sim.status === "success";
  const star = (on: boolean) => <span className={on ? "on" : ""}>★</span>;
  return (
    <>
      <h2 className={ok ? "good" : "bad"}>{t(ok ? "out.complete" : "out.failed")}</h2>
      {!ok && <p className="fail-reason">{failText(sim.failReason)}</p>}
      <div className="big-stars">
        {star(g.stars >= 1)}
        {star(ok && g.underBudget)}
        {star(ok && g.inTime)}
      </div>
      <div className="outcome-grid">
        <Cell label={t("out.cost")} value={money(tt.cost)} cls={g.underBudget ? "good" : "bad"} extra={t("out.goal", { v: money(sc.challenge.maxCost) })} />
        <Cell label={t("out.time")} value={`${sim.t}s`} cls={g.inTime ? "good" : "bad"} extra={t("out.goal", { v: `${sc.challenge.maxTime}s` })} />
        <Cell label={t("out.mainPeak")} value={fmtK(sim.root.peakTokens)} extra={t("out.ofWindow", { pct: pct(sim.root.peakFill) })} />
        <Cell label={t("out.inputBilled")} value={fmtK(tt.tokensIn)} extra={t("stat.cached", { pct: pct(tt.tokensIn ? tt.cachedIn / tt.tokensIn : 0) })} />
        <Cell label={t("out.subagents")} value={String(tt.agents - 1)} />
        <Cell label={t("out.loopsComp")} value={`${tt.loops} · ${tt.compactions}`} />
      </div>
      <div className="lesson">
        <b>{t("out.lesson")}</b>
        <p>{scText(sc.id, "lesson", sc.lesson)}</p>
      </div>
      <div className="modal-actions">
        <button onClick={() => onAction("retry")}>{t("out.retry")}</button>
        <button className="primary" onClick={() => onAction("reseed")}>
          {t("out.newSeed")}
        </button>
        <button onClick={() => onAction("bench")}>{t("out.benchAll")}</button>
        <button onClick={() => onAction("close")}>{t("out.close")}</button>
      </div>
    </>
  );
}

function Cell({ label, value, extra, cls }: { label: string; value: string; extra?: string; cls?: string }) {
  return (
    <div>
      <span>{label}</span>
      <b className={cls}>{value}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}

const BENCH_COLS = ["model", "success", "cost", "time", "peak", "loops", "comp", "fail"];

export function BenchView({ scenario: sc, rows, progress, onClose }: { scenario: Scenario; rows: BenchRow[]; progress: string; onClose: () => void }) {
  const { t } = useI18n();
  const sorted = [...rows].sort((a, b) => b.successRate - a.successRate || a.avgCost - b.avgCost);
  return (
    <>
      <h2>{t("bench.title", { s: scText(sc.id, "title", sc.title) })}</h2>
      <p className="muted small">
        {t("bench.desc", { n: rows[0]?.runs ?? 0 })} {progress} {t("bench.note")}
      </p>
      <div className="table-wrap">
        <table className="bench">
          <thead>
            <tr>
              {BENCH_COLS.map((k) => (
                <th key={k}>{t(`bench.${k}`)}</th>
              ))}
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
                <td className={r.avgCost <= sc.challenge.maxCost ? "good" : "bad"}>{money(r.avgCost)}</td>
                <td>{r.avgTime.toFixed(0)}s</td>
                <td>
                  {fmtK(r.avgPeakTokens)} <small className="muted">{pct(r.avgPeakFill)}</small>
                </td>
                <td>{r.avgLoops.toFixed(1)}</td>
                <td>{r.avgCompactions.toFixed(1)}</td>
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

export function HelpView({ onClose }: { onClose: () => void }) {
  const { t, th } = useI18n();
  return (
    <>
      <h2>{t("help.title")}</h2>
      <div className="help">
        {["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10", "p11"].map((k) => (
          <Html key={k} as="p" html={th(`help.${k}`)} />
        ))}
        <Html as="p" className="muted small" html={th("help.keys")} />
      </div>
      <div className="modal-actions">
        <button className="primary" onClick={onClose}>
          {t("help.ok")}
        </button>
      </div>
    </>
  );
}
