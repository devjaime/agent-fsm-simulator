import { fmtK, pct } from "../../../domain/engine";
import type { FleetAgent, FleetSimulation, TaskRow } from "../../../domain/fleet";
import { STATE_COLORS, TASK_COLORS } from "../../../ui/theme";
import { failText, money } from "../../format";
import { useI18n } from "../../i18n";
import { LoopStrip } from "../common/LoopStrip";

/** The selected DB row (status, attempts, history) and the agent working on it. */
export function TaskInspector({ sim, task, agent }: { sim: FleetSimulation; task: TaskRow | null; agent: FleetAgent | null }) {
  const { t } = useI18n();
  return (
    <div id="inspector">
      {task && <Row sim={sim} task={task} />}
      {agent ? <AgentBox agent={agent} /> : <p className="muted small">{t("ti.none")}</p>}
    </div>
  );
}

function Row({ sim, task }: { sim: FleetSimulation; task: TaskRow }) {
  const { t } = useI18n();
  const max = sim.cfg.fleet.maxAttempts >= 99 ? "∞" : sim.cfg.fleet.maxAttempts;
  return (
    <>
      <div className="insp-head">
        <b>{t("ti.title", { id: task.id })}</b>
        <span className="state-chip" style={{ background: TASK_COLORS[task.status] }}>
          {t(`task.${task.status}`)}
        </span>
      </div>
      <div className="metrics">
        <Metric label={t("ti.attempts")} value={`${task.attempts}/${max}`} />
        <Metric label={t("ti.agents")} value={`${task.agentIds.length} · ${task.live}`} />
        <Metric label={t("ti.cost")} value={money(task.cost)} />
      </div>
      {task.poison && <div className="fail-reason">☠ {t("ti.poison")}</div>}
      {task.lintFeedback && <p className="small">↻ {t("ti.lint")}</p>}
      <details className="startup-detail" open>
        <summary>{t("ti.history")}</summary>
        <ul className="breakdown">
          {task.history.slice(-8).map((h, i) => (
            <li key={`${h.t}-${i}`}>
              <span>
                {h.t}s · {t(`tev.${h.event}`)}
              </span>
              <b>{t(`task.${h.to}`)}</b>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function AgentBox({ agent: a }: { agent: FleetAgent }) {
  const { t } = useI18n();
  const ctx = a.ctxBase + a.ctxHistory;
  const truths = [a.duplicate && t("ti.dup"), a.mistake && t("ti.mistake"), a.bug && t("ti.bug")].filter(Boolean) as string[];
  return (
    <>
      <div className="insp-head">
        <div>
          <b>{a.role === "dispatcher" ? t("ti.dispatcher") : t("ti.agent")}</b> <span className="muted">· {a.id} · {a.model.name}</span>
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
        {a.role === "worker" && <Metric label={t("insp.work")} value={`${a.workDone}/${a.workTotal}`} />}
        <Metric label={t("insp.turns")} value={String(a.turns)} />
        <Metric label={t("insp.cost")} value={money(a.cost)} />
        <Metric label={t("insp.inputTokens")} value={fmtK(a.tokensIn)} extra={t("stat.cached", { pct: a.tokensIn ? pct(a.cachedIn / a.tokensIn) : "0%" })} />
        <Metric label={t("insp.compLoops")} value={`${a.compactions} · ${a.loops}`} />
      </div>
      {a.failReason && <div className="fail-reason">✕ {failText(a.failReason)}</div>}
      {a.role === "worker" && (
        <p className="muted small">
          {t("ti.hidden")}: {truths.length ? truths.join(" · ") : t("ti.clean")}
        </p>
      )}
      <p className="muted small">{t(`state.${a.state}.desc`)}</p>
    </>
  );
}

function Metric({ label, value, extra }: { label: string; value: string; extra?: string }) {
  return (
    <div>
      <span>{label}</span>
      <b>{value}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}
