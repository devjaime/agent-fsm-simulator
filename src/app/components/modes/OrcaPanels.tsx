import { pct } from "../../../domain/engine";
import { gradeOrca, type Lane, type OrcaAgent, type OrcaScenario, type OrcaSettings, type OrcaSimulation } from "../../../domain/orca";
import { scText } from "../../../ui/i18n";
import { LANE_COLORS } from "../../../ui/theme";
import { failText, money } from "../../format";
import { useI18n } from "../../i18n";
import { Check, Html, Range } from "../common/controls";
import type { OutcomeAction } from "../modals/Modals";
import { AgentBox, BigStars, Cell, Chip, Choice, Metric, ProgressChip } from "./ModeParts";
import { OutcomeActions } from "./SwarmPanels";

export function OrcaMissionCard({ scenario: sc, onReapply }: { scenario: OrcaScenario; onReapply: () => void }) {
  const { t, th } = useI18n();
  const bits = Object.entries(sc.setup.orca ?? {}).map(([k, v]) => `${k} = ${v}`);
  return (
    <section className="card scenario">
      <div className="section-title">{t("mission.title")}</div>
      <h2>{scText(sc.id, "title", sc.title)}</h2>
      <p className="prompt">“{scText(sc.id, "prompt", sc.prompt)}”</p>
      <p className="muted small">{sc.bestOf ? t("om.bestOf", { lane: sc.lanes[0].name }) : t("om.lanes", { names: sc.lanes.map((l) => l.name).join(", ") })}</p>
      <div className="stars-goal">
        <span>{t(sc.bestOf ? "om.goalBest" : "om.goalLanded")}</span>
        <span>{t("mission.cost", { v: money(sc.challenge.maxCost) })}</span>
        <span>{t("om.goalClean", { s: sc.challenge.maxTime })}</span>
      </div>
      <Html as="p" className="muted small" html={th("mission.naive", { bits: bits.join(", ") || t("mission.defaults") })} />
      <button className="small-btn" onClick={onReapply}>
        {t("mission.reapply")}
      </button>
    </section>
  );
}

export function OrcaCard({ scenario, orca, onChange }: { scenario: OrcaScenario; orca: OrcaSettings; onChange: (o: OrcaSettings) => void }) {
  const { t } = useI18n();
  const set = <K extends keyof OrcaSettings>(k: K, v: OrcaSettings[K]) => onChange({ ...orca, [k]: v });
  return (
    <section className="card">
      <div className="section-title">{t("os.title")}</div>
      <Choice
        label={t("os.isolation")}
        hint={t("os.isolation.hint")}
        value={orca.isolation}
        options={[
          ["worktrees", t("os.isolation.worktrees")],
          ["shared", t("os.isolation.shared")],
        ]}
        onChange={(v) => set("isolation", v)}
      />
      <Choice
        label={t("os.startup")}
        hint={t("os.startup.hint")}
        value={orca.startup}
        options={[
          ["wait-for-setup", "wait-for-setup"],
          ["start-immediately", "start-immediately"],
        ]}
        onChange={(v) => set("startup", v)}
      />
      <Check label={t("os.sharedDirectories")} hint={t("os.sharedDirectories.hint")} checked={orca.sharedDirectories} onChange={(v) => set("sharedDirectories", v)} />
      {!scenario.bestOf && !scenario.coordinated && (
        <Check label={t("os.splitByBoundaries")} hint={t("os.splitByBoundaries.hint")} checked={orca.splitByBoundaries} onChange={(v) => set("splitByBoundaries", v)} />
      )}
      {scenario.bestOf && <Range label={t("os.bestOfN")} hint={t("os.bestOfN.hint")} value={orca.bestOfN} min={1} max={4} onChange={(v) => set("bestOfN", v)} />}
      {scenario.coordinated && (
        <Choice
          label={t("os.coordinator")}
          hint={t("os.coordinator.hint")}
          value={orca.coordinator}
          options={[
            ["event", t("os.coordinator.event")],
            ["polling", t("os.coordinator.polling")],
          ]}
          onChange={(v) => set("coordinator", v)}
        />
      )}
      {!scenario.coordinated && (
        <Choice
          label={t("os.review")}
          hint={t("os.review.hint")}
          value={orca.review}
          options={[
            ["careful", t("og.review.careful")],
            ["rubber-stamp", t("og.review.rubber-stamp")],
          ]}
          onChange={(v) => set("review", v)}
        />
      )}
      <Choice
        label={t("os.permissions")}
        hint={t("os.permissions.hint")}
        value={orca.permissions}
        options={[
          ["manual", t("os.permissions.manual")],
          ["yolo", t("os.permissions.yolo")],
        ]}
        onChange={(v) => set("permissions", v)}
      />
      <Range label={t("fs.agentMaxTurns")} hint={t("fs.agentMaxTurns.hint")} value={orca.agentMaxTurns} min={10} max={100} step={5} onChange={(v) => set("agentMaxTurns", v)} />
      <Range label={t("fs.budgetUsd")} hint={t("fs.budgetUsd.hint")} value={orca.budgetUsd} display={`$${orca.budgetUsd}`} min={2} max={60} step={1} onChange={(v) => set("budgetUsd", v)} />
    </section>
  );
}

export function OrcaStatsBar({ sim }: { sim: OrcaSimulation }) {
  const { t } = useI18n();
  const tt = sim.totals();
  return (
    <div className="stats">
      <div className={`chip status ${sim.status}`}>{t(`status.${sim.status}`)}</div>
      <Chip label={t("stat.time")} value={`${sim.t}s`} />
      <Chip label={t("stat.cost")} value={money(tt.cost)} extra={`/ ${money(sim.cfg.orca.budgetUsd)}`} />
      <Chip label={t("ostat.landed")} value={`${tt.landed}/${tt.required}`} />
      <Chip label={t("ostat.human")} value={tt.humanQueue} extra={t("ostat.busy", { s: tt.humanBusy })} warn={tt.humanQueue > 2} />
      <Chip label={t("ostat.conflicts")} value={tt.conflicts} warn={tt.conflicts > 0} />
      <Chip label={t("ostat.clobbers")} value={tt.clobbers} warn={tt.clobbers > 0} />
      <Chip label={t("ostat.incidents")} value={tt.incidents} extra={t("ostat.approvals", { n: tt.approvals })} warn={tt.incidents > 0} />
      <Chip label={t("ostat.escaped")} value={tt.escaped} warn={tt.escaped > 0} />
      {sim.coordinator && <Chip label={t("ostat.coordTokens")} value={`${(tt.coordinatorTokens / 1000).toFixed(0)}k`} />}
      <ProgressChip value={tt.progress} />
    </div>
  );
}

export function OrcaInspector({ sim, lane, agent }: { sim: OrcaSimulation; lane: Lane | null; agent: OrcaAgent | null }) {
  const { t } = useI18n();
  return (
    <div id="inspector">
      {lane && <LaneBox sim={sim} lane={lane} />}
      {agent ? (
        <AgentBox agent={agent} title={t(agent.role === "coordinator" ? "og.coordinator" : "oi.agent")}>
          {agent.role === "worker" && <Metric label={t("insp.work")} value={`${agent.workDone}/${agent.workTotal}`} />}
        </AgentBox>
      ) : (
        <p className="muted small">{t("oi.none")}</p>
      )}
    </div>
  );
}

function LaneBox({ sim, lane: l }: { sim: OrcaSimulation; lane: Lane }) {
  const { t } = useI18n();
  return (
    <>
      <div className="insp-head">
        <b>⎇ {l.name}</b>
        <span className="state-chip" style={{ background: LANE_COLORS[l.status] }}>
          {t(`lane.${l.status}`)}
        </span>
      </div>
      <div className="metrics">
        <Metric label={t("oi.model")} value={l.model.short} />
        <Metric label={t("oi.runs")} value={`${l.agentIds.length} · ↻${l.rounds}`} />
        <Metric label={t("oi.disk")} value={`${l.diskMb} MB`} />
        <Metric label={t("oi.files")} value={l.files.join(", ") || "—"} />
      </div>
      <p className="muted small">
        {t("ti.hidden")}: {l.bug ? t(sim.cfg.scenario.bestOf ? "oi.notFixed" : "oi.bug") : t("ti.clean")}
        {l.incident ? ` · ${t("oi.incident")}` : ""}
      </p>
      <details className="startup-detail" open>
        <summary>{t("ti.history")}</summary>
        <ul className="breakdown">
          {l.history.slice(-8).map((h, i) => (
            <li key={`${h.t}-${i}`}>
              <span>
                {h.t}s · {h.event}
              </span>
              <b>{t(`lane.${h.to}`)}</b>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

export function OrcaOutcomeView({ sim, onAction }: { sim: OrcaSimulation; onAction: (a: OutcomeAction) => void }) {
  const { t } = useI18n();
  const g = gradeOrca(sim);
  const tt = sim.totals();
  const sc = sim.cfg.scenario;
  const ok = sim.status === "success";
  return (
    <>
      <h2 className={ok ? "good" : "bad"}>{t(ok ? "out.complete" : "out.failed")}</h2>
      {!ok && <p className="fail-reason">{failText(sim.failReason)}</p>}
      <BigStars on={[g.stars >= 1, ok && g.underBudget, ok && g.inTime && g.clean]} />
      <div className="outcome-grid">
        <Cell label={t("ostat.landed")} value={`${tt.landed}/${tt.required} · ${pct(tt.landedShare)}`} cls={tt.landedShare >= sc.challenge.minLanded ? "good" : "bad"} />
        <Cell label={t("out.cost")} value={money(tt.cost)} cls={g.underBudget ? "good" : "bad"} extra={t("out.goal", { v: money(sc.challenge.maxCost) })} />
        <Cell label={t("oout.clean")} value={`${tt.escaped} · ${tt.incidents}`} cls={g.clean ? "good" : "bad"} extra={t("oout.cleanHint")} />
        <Cell label={t("out.time")} value={`${sim.t}s`} cls={g.inTime ? "good" : "bad"} extra={t("out.goal", { v: `${sc.challenge.maxTime}s` })} />
        <Cell label={t("ostat.conflicts")} value={String(tt.conflicts)} />
        <Cell label={t("oout.env")} value={`${tt.clobbers} · ${tt.envFailures}`} />
        <Cell label={t("oout.review")} value={`${tt.annotations} · ${tt.ciFails}`} />
        <Cell label={t("oout.human")} value={`${tt.humanBusy}s · ${tt.approvals}`} />
        <Cell label={t("oout.disk")} value={`${(tt.diskPeakMb / 1000).toFixed(2)} GB · ${tt.setupSeconds}s`} />
        {sim.coordinator && <Cell label={t("ostat.coordTokens")} value={`${(tt.coordinatorTokens / 1000).toFixed(0)}k`} />}
      </div>
      <div className="lesson">
        <b>{t("out.lesson")}</b>
        <p>{scText(sc.id, "lesson", sc.lesson)}</p>
      </div>
      <OutcomeActions onAction={onAction} />
    </>
  );
}
