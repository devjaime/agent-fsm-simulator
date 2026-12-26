import { startupTokens } from "../../../domain/catalog";
import { fmtK, pct, type Agent, type Simulation } from "../../../domain/engine";
import { priceFor } from "../../../domain/models";
import { STATE_COLORS } from "../../../ui/theme";
import { failText, money } from "../../format";
import { useI18n } from "../../i18n";
import { LoopStrip } from "../common/LoopStrip";
import { BreakdownList } from "../left/StartupCard";

export function Inspector({ sim, agent: a }: { sim: Simulation; agent: Agent }) {
  const { t } = useI18n();
  const ctx = sim.ctx(a);
  const win = a.model.contextWindow;
  const basePct = Math.min(100, (a.ctxBase / win) * 100);
  const histPct = Math.min(100 - basePct, (a.ctxHistory / win) * 100);
  const maxTurns = Math.round(sim.cfg.settings.maxTurns * (sim.cfg.settings.autoRetryLoop ? 1.5 : 1));
  const rot = sim.rotFactor(a);
  const conf = sim.toolConfusion(a);
  const st = startupTokens(sim.loadout, sim.cfg.settings, a.role);
  const longRate = Boolean(a.model.longContext) && priceFor(a.model, ctx).in !== a.model.priceIn;
  const cached = (n: number, d: number) => t("stat.cached", { pct: d ? pct(n / d) : "0%" });

  return (
    <div id="inspector">
      <div className="insp-head">
        <div>
          <b>{a.role === "orchestrator" ? t("insp.orchestrator") : a.name}</b> <span className="muted">· {a.model.name}</span>
          {a.specialist && <span className="tag ok">{t("insp.specialist")}</span>}
        </div>
        <span className="state-chip" style={{ background: STATE_COLORS[a.state] }}>
          {t(`state.${a.state}`)}
        </span>
      </div>
      <div className="ctx-line">
        <b>{fmtK(ctx)}</b> / {fmtK(win)} tokens <span className="muted">· {t("insp.peak", { tokens: fmtK(a.peakTokens), pct: pct(a.peakFill) })}</span>
      </div>
      <div className="stack-bar">
        <div className="seg base" style={{ width: `${basePct}%` }} />
        <div className="seg hist" style={{ width: `${histPct}%` }} />
      </div>
      <div className="legend">
        <span className="dot base" />
        {t("insp.startup")} {fmtK(a.ctxBase)} <span className="dot hist" />
        {t("insp.history")} {fmtK(a.ctxHistory)}
        {longRate && <span className="tag est">{t("insp.longctx")}</span>}
      </div>
      {a.model.loop && <LoopStrip loop={a.model.loop} agent={a} />}
      <div className="metrics">
        <Metric label={t("insp.work")} value={`${a.workDone}/${a.workTotal}`} extra={a.workAssigned ? t("insp.delegated", { n: a.workAssigned }) : undefined} />
        <Metric label={t("insp.turns")} value={`${a.turns}/${maxTurns}`} />
        <Metric label={t("insp.toolSuccess")} value={pct(sim.successProb(a))} />
        <Metric label={t("insp.ctxQuality")} value={pct(rot)} bad={rot < 0.9} extra={t("insp.horizon", { n: fmtK(a.model.qualityHorizon) })} />
        <Metric label={t("insp.toolSel")} value={pct(conf)} bad={conf < 1} />
        <Metric label={t("insp.cost")} value={money(a.cost)} />
        <Metric label={t("insp.inputTokens")} value={fmtK(a.tokensIn)} extra={cached(a.cachedIn, a.tokensIn)} />
        <Metric label={t("insp.compLoops")} value={`${a.compactions} · ${a.loops}`} />
      </div>
      {a.failReason && <div className="fail-reason">✕ {failText(a.failReason)}</div>}
      <details className="startup-detail">
        <summary>{t("insp.breakdown", { n: fmtK(st.total) })}</summary>
        <BreakdownList items={st.items.filter((i) => i.tokens > 0)} />
      </details>
      <p className="muted small">{t(`state.${a.state}.desc`)}</p>
    </div>
  );
}

function Metric({ label, value, extra, bad }: { label: string; value: string; extra?: string; bad?: boolean }) {
  return (
    <div>
      <span>{label}</span>
      <b className={bad ? "bad" : ""}>{value}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}
