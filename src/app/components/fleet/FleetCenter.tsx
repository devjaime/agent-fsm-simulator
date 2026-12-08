import { useRef } from "react";
import { fmtK, pct } from "../../../domain/engine";
import type { FleetSimulation } from "../../../domain/fleet";
import { drawFleetChart } from "../../../ui/fleetChart";
import { FleetGridView } from "../../../ui/fleetGrid";
import { money } from "../../format";
import { useI18n } from "../../i18n";
import { useAnimationFrame } from "../../useAnimationFrame";

export function FleetStatsBar({ sim }: { sim: FleetSimulation }) {
  const { t } = useI18n();
  const tt = sim.totals();
  const ch = sim.cfg.scenario.challenge;
  return (
    <div className="stats">
      <div className={`chip status ${sim.status}`}>{t(`status.${sim.status}`)}</div>
      <Chip label={t("stat.time")} value={`${sim.t}s`} />
      <Chip label={t("stat.cost")} value={money(tt.cost)} extra={`/ ${money(sim.cfg.fleet.budgetUsd)}`} />
      <Chip label={t("fstat.live")} value={`${tt.live}/${sim.cfg.fleet.concurrency}`} extra={t("fstat.spawned", { n: tt.agents })} />
      <Chip label={t("fstat.delivered")} value={pct(tt.delivered)} warn={sim.status !== "running" && tt.delivered < ch.minDelivered} />
      <Chip label={t("fstat.reverts")} value={`${tt.reverted} · ${pct(tt.revertRate)}`} warn={tt.revertRate > ch.maxRevertRate} />
      <Chip label={t("fstat.dead")} value={tt.dead} warn={tt.dead > 0} />
      <Chip label={t("fstat.rate")} value={fmtK(tt.rateLimited)} extra={tt.blockedSeconds ? t("fstat.blocked", { s: tt.blockedSeconds }) : undefined} warn={tt.blockedSeconds > 0} />
      <Chip label={t("fstat.dups")} value={tt.duplicates} extra={tt.duplicates ? t("fstat.wasted", { usd: money(tt.wastedCost) }) : undefined} warn={tt.duplicates > 0} />
      <div className="chip grow">
        <span>{t("stat.progress")}</span>
        <div className="bar">
          <div style={{ width: `${tt.progress * 100}%` }} />
        </div>
        <b>{pct(tt.progress)}</b>
      </div>
    </div>
  );
}

function Chip({ label, value, extra, warn }: { label: string; value: string | number; extra?: string; warn?: boolean }) {
  return (
    <div className="chip">
      <span>{label}</span>
      <b className={warn ? "warn" : ""}>{value}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}

export function FleetStage({ sim, selectedId, onSelect }: { sim: FleetSimulation; selectedId: string; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<FleetGridView | null>(null);
  useAnimationFrame((now) => {
    if (!canvas.current) return;
    view.current ??= new FleetGridView(canvas.current);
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
      <div className="stage-hint">{t("grid.hint")}</div>
    </div>
  );
}

export function FleetChartPanel({ sim }: { sim: FleetSimulation }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  useAnimationFrame(() => canvas.current && drawFleetChart(canvas.current, sim));
  return (
    <div className="chart-wrap">
      <div className="section-title">{t("fchart.title")}</div>
      <canvas id="chart" ref={canvas} />
    </div>
  );
}
