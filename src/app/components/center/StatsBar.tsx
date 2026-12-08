import { fmtK, pct, type Simulation } from "../../../domain/engine";
import { money } from "../../format";
import { useI18n } from "../../i18n";

export function StatsBar({ sim }: { sim: Simulation }) {
  const { t } = useI18n();
  const tt = sim.totals();
  const cacheRate = tt.tokensIn > 0 ? tt.cachedIn / tt.tokensIn : 0;
  return (
    <div className="stats">
      <div className={`chip status ${sim.status}`}>{t(`status.${sim.status}`)}</div>
      <Chip label={t("stat.time")} value={`${sim.t}s`} />
      <Chip label={t("stat.cost")} value={money(tt.cost)} extra={`/ ${money(sim.cfg.settings.budgetUsd)}`} />
      <Chip label={t("stat.input")} value={fmtK(tt.tokensIn)} extra={t("stat.cached", { pct: pct(cacheRate) })} />
      <Chip label={t("stat.output")} value={fmtK(tt.tokensOut)} />
      <Chip label={t("stat.turns")} value={tt.turns} />
      <Chip label={t("stat.agents")} value={tt.agents} />
      <Chip label={t("stat.compactions")} value={tt.compactions} />
      <Chip label={t("stat.loops")} value={tt.loops} warn={tt.loops > 0} />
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
