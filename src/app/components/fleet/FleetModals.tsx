import type { FleetBenchRow } from "../../../domain/benchmark";
import { fmtK, pct } from "../../../domain/engine";
import { gradeFleet, type FleetScenario, type FleetSimulation } from "../../../domain/fleet";
import { scText } from "../../../ui/i18n";
import { failText, money } from "../../format";
import { useI18n } from "../../i18n";
import { SpecsTag } from "../common/controls";
import type { OutcomeAction } from "../modals/Modals";

export function FleetOutcomeView({ sim, onAction }: { sim: FleetSimulation; onAction: (a: OutcomeAction) => void }) {
  const { t } = useI18n();
  const g = gradeFleet(sim);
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
        {star(ok && g.quality && g.inTime)}
      </div>
      <div className="outcome-grid">
        <Cell label={t("fout.delivered")} value={pct(tt.delivered)} cls={tt.delivered >= sc.challenge.minDelivered ? "good" : "bad"} extra={t("fout.goal", { v: `≥ ${pct(sc.challenge.minDelivered)}` })} />
        <Cell label={t("out.cost")} value={money(tt.cost)} cls={g.underBudget ? "good" : "bad"} extra={t("out.goal", { v: money(sc.challenge.maxCost) })} />
        <Cell label={t("fout.reverts")} value={pct(tt.revertRate)} cls={g.quality ? "good" : "bad"} extra={t("fout.goal", { v: `≤ ${pct(sc.challenge.maxRevertRate)}` })} />
        <Cell label={t("out.time")} value={`${sim.t}s`} cls={g.inTime ? "good" : "bad"} extra={t("out.goal", { v: `${sc.challenge.maxTime}s` })} />
        <Cell label={t("fout.rejected")} value={`${tt.rejectedLint} · ${tt.rejectedCi}`} />
        <Cell label={t("fout.dead")} value={String(tt.dead)} />
        <Cell label={t("fout.waste")} value={`${tt.duplicates} · ${money(tt.wastedCost)}`} />
        <Cell label={t("fout.incidents")} value={`${tt.crashes} · ${tt.leaseExpired}`} />
        <Cell label={t("fout.rate")} value={`${fmtK(tt.rateLimited)} · ${tt.blockedSeconds}s`} />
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

const COLS = ["bench.model", "bench.success", "fbench.delivered", "fbench.reverts", "bench.cost", "bench.time", "fbench.rate", "bench.fail"];

export function FleetBenchView({ scenario: sc, rows, progress, onClose }: { scenario: FleetScenario; rows: FleetBenchRow[]; progress: string; onClose: () => void }) {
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
              {COLS.map((k) => (
                <th key={k}>{t(k)}</th>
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
                <td className={r.avgDelivered >= sc.challenge.minDelivered ? "good" : "bad"}>{pct(r.avgDelivered)}</td>
                <td className={r.avgRevertRate <= sc.challenge.maxRevertRate ? "good" : "bad"}>{pct(r.avgRevertRate)}</td>
                <td className={r.avgCost <= sc.challenge.maxCost ? "good" : "bad"}>{money(r.avgCost)}</td>
                <td>{r.avgTime.toFixed(0)}s</td>
                <td>{fmtK(r.avgRateLimited)}</td>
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
