import { fmtK, pct } from "../../../domain/engine";
import { gradeSwarm, type SurfaceNode, type SwarmAgent, type SwarmScenario, type SwarmSettings, type SwarmSimulation } from "../../../domain/swarm";
import { scText } from "../../../ui/i18n";
import { failText, money } from "../../format";
import { useI18n } from "../../i18n";
import { Check, Html, Range } from "../common/controls";
import type { OutcomeAction } from "../modals/Modals";
import { AgentBox, BigStars, Cell, Chip, Choice, Metric, ProgressChip } from "./ModeParts";

export function SwarmMissionCard({ scenario: sc, onReapply }: { scenario: SwarmScenario; onReapply: () => void }) {
  const { t, th } = useI18n();
  const bits = Object.entries(sc.setup.swarm ?? {}).map(([k, v]) => `${k} = ${v}`);
  return (
    <section className="card scenario">
      <div className="section-title">{t("mission.title")}</div>
      <h2>{scText(sc.id, "title", sc.title)}</h2>
      <p className="prompt">“{scText(sc.id, "prompt", sc.prompt)}”</p>
      <p className="muted small">{t("sm.surface", { nodes: sc.nodes, hosts: sc.hosts, vulns: sc.vulns })}</p>
      <div className="stars-goal">
        <span>{t("sm.goalFound", { v: pct(sc.challenge.minFound) })}</span>
        <span>{t("mission.cost", { v: money(sc.challenge.maxCost) })}</span>
        <span>{t("sm.goalChained", { v: pct(sc.challenge.minChained), s: sc.challenge.maxTime })}</span>
      </div>
      <Html as="p" className="muted small" html={th("mission.naive", { bits: bits.join(", ") || t("mission.defaults") })} />
      <button className="small-btn" onClick={onReapply}>
        {t("mission.reapply")}
      </button>
    </section>
  );
}

export function SwarmCard({ swarm, onChange }: { swarm: SwarmSettings; onChange: (s: SwarmSettings) => void }) {
  const { t } = useI18n();
  const set = <K extends keyof SwarmSettings>(k: K, v: SwarmSettings[K]) => onChange({ ...swarm, [k]: v });
  const isSwarm = swarm.topology === "swarm";
  const check = (k: "substrate" | "sharedDb" | "chat" | "leaders") => <Check label={t(`ss.${k}`)} hint={t(`ss.${k}.hint`)} checked={swarm[k]} onChange={(v) => set(k, v)} />;
  return (
    <section className="card">
      <div className="section-title">{t("ss.title")}</div>
      <Choice
        label={t("ss.topology")}
        hint={t("ss.topology.hint")}
        value={swarm.topology}
        options={[
          ["orchestrator", t("ss.topology.orchestrator")],
          ["swarm", t("ss.topology.swarm")],
        ]}
        onChange={(v) => set("topology", v)}
      />
      {isSwarm && <Range label={t("ss.size")} hint={t("ss.size.hint")} value={swarm.size} min={2} max={16} onChange={(v) => set("size", v)} />}
      {isSwarm && check("substrate")}
      {isSwarm && check("sharedDb")}
      {isSwarm && check("chat")}
      {isSwarm && check("leaders")}
      <Range label={t("fs.agentMaxTurns")} hint={t("fs.agentMaxTurns.hint")} value={swarm.agentMaxTurns} min={50} max={600} step={25} onChange={(v) => set("agentMaxTurns", v)} />
      <Range label={t("fs.budgetUsd")} hint={t("fs.budgetUsd.hint")} value={swarm.budgetUsd} display={`$${swarm.budgetUsd}`} min={5} max={100} step={5} onChange={(v) => set("budgetUsd", v)} />
    </section>
  );
}

export function SwarmStatsBar({ sim }: { sim: SwarmSimulation }) {
  const { t } = useI18n();
  const tt = sim.totals();
  const ch = sim.cfg.scenario.challenge;
  const done = sim.status !== "running" && sim.status !== "ready";
  return (
    <div className="stats">
      <div className={`chip status ${sim.status}`}>{t(`status.${sim.status}`)}</div>
      <Chip label={t("stat.time")} value={`${sim.t}s`} />
      <Chip label={t("stat.cost")} value={money(tt.cost)} extra={`/ ${money(sim.cfg.swarm.budgetUsd)}`} />
      <Chip label={t("sstat.agents")} value={`${tt.active}/${tt.agents}`} />
      <Chip label={t("sstat.found")} value={`${tt.found}/${tt.vulns}`} extra={pct(tt.foundShare)} warn={done && tt.foundShare < ch.minFound} />
      <Chip label={t("sstat.chained")} value={`${tt.foundChained}/${tt.chained}`} warn={done && tt.chainedShare < ch.minChained} />
      <Chip label={t("sstat.dups")} value={tt.duplicates} extra={tt.duplicates ? t("fstat.wasted", { usd: money(tt.wastedCost) }) : undefined} warn={tt.duplicates > 0} />
      {sim.cfg.swarm.topology === "swarm" && <Chip label={t("sstat.chat")} value={tt.messages} extra={t("sstat.asks", { a: tt.asks, b: tt.answers })} />}
      {sim.orchestrator && <Chip label={t("sstat.orchCtx")} value={fmtK(tt.orchestratorCtx)} extra={pct(tt.orchestratorCtx / sim.orchestrator.model.contextWindow)} warn={tt.orchestratorCtx > 0.7 * sim.orchestrator.model.contextWindow} />}
      <ProgressChip value={tt.progress} />
    </div>
  );
}

export function SwarmInspector({ sim, agent, node }: { sim: SwarmSimulation; agent: SwarmAgent | null; node: SurfaceNode | null }) {
  const { t } = useI18n();
  return (
    <div id="inspector">
      {node && <NodeBox sim={sim} node={node} />}
      {agent ? (
        <AgentBox agent={agent} title={t(`role.${agent.role}`)}>
          <Metric label={t("si.job")} value={agent.job ? `${sim.nodes[agent.job.node].label} · ${t(`job.${agent.job.mode}`)}` : "—"} />
          <Metric label={t("si.known")} value={`${agent.known.size} · ${agent.explored.size}`} />
          <Metric label={t("si.found")} value={String(agent.found)} />
          <Metric label={t("si.memory")} value={[...agent.memory].join(", ") || "—"} />
        </AgentBox>
      ) : (
        !node && <p className="muted small">{t("si.none")}</p>
      )}
    </div>
  );
}

function NodeBox({ sim, node: n }: { sim: SwarmSimulation; node: SurfaceNode }) {
  const { t } = useI18n();
  const v = n.vuln;
  return (
    <>
      <div className="insp-head">
        <b>{n.label}</b>
        <span className="muted">{t(`kind.${n.kind}`)}</span>
      </div>
      <div className="metrics">
        <Metric label={t("si.state")} value={n.tested ? t("sg.tested") : n.mapped ? t("sg.mapped") : sim.isKnown(n.id) ? t("sg.known") : t("si.unknown")} />
        <Metric label={t("si.visits")} value={`${n.visits}`} />
        <Metric label={t("si.claim")} value={n.claim ?? "—"} />
        {n.leaks && <Metric label={t("si.leaks")} value={`🔑 ${n.leaks}`} />}
      </div>
      {v && (
        <p className="small">
          {v.found ? "🎯" : v.blocked ? "🔒" : "·"} {t(`vuln.${v.category}`)} · {t(v.obvious ? "si.obvious" : "si.hidden")}
          {v.needs ? ` · ${t("si.needs", { art: v.needs })}` : ""}
          {v.found ? ` · ${t("si.foundBy", { who: v.foundBy ?? "?" })}` : ""}
        </p>
      )}
    </>
  );
}

export function SwarmOutcomeView({ sim, onAction }: { sim: SwarmSimulation; onAction: (a: OutcomeAction) => void }) {
  const { t } = useI18n();
  const g = gradeSwarm(sim);
  const tt = sim.totals();
  const sc = sim.cfg.scenario;
  const ok = sim.status === "success";
  return (
    <>
      <h2 className={ok ? "good" : "bad"}>{t(ok ? "out.complete" : "out.failed")}</h2>
      {!ok && <p className="fail-reason">{failText(sim.failReason)}</p>}
      <BigStars on={[g.stars >= 1, ok && g.underBudget, ok && g.inTime && g.deep]} />
      <div className="outcome-grid">
        <Cell label={t("sstat.found")} value={`${tt.found}/${tt.vulns} · ${pct(tt.foundShare)}`} cls={tt.foundShare >= sc.challenge.minFound ? "good" : "bad"} extra={t("fout.goal", { v: `≥ ${pct(sc.challenge.minFound)}` })} />
        <Cell label={t("out.cost")} value={money(tt.cost)} cls={g.underBudget ? "good" : "bad"} extra={t("out.goal", { v: money(sc.challenge.maxCost) })} />
        <Cell label={t("sstat.chained")} value={pct(tt.chainedShare)} cls={g.deep ? "good" : "bad"} extra={t("fout.goal", { v: `≥ ${pct(sc.challenge.minChained)}` })} />
        <Cell label={t("out.time")} value={`${sim.t}s`} cls={g.inTime ? "good" : "bad"} extra={t("out.goal", { v: `${sc.challenge.maxTime}s` })} />
        <Cell label={t("sstat.dups")} value={`${tt.duplicates} · ${money(tt.wastedCost)}`} />
        <Cell label={t("sstat.chat")} value={`${tt.messages} · ${tt.answers}/${tt.asks}`} />
        <Cell label={t("sout.leaders")} value={`${tt.leadersElected} · ${tt.leadersDeposed}`} />
        <Cell label={t("sout.explored")} value={`${tt.explored}/${tt.nodes}`} />
        {sim.orchestrator && <Cell label={t("sstat.orchCtx")} value={fmtK(tt.orchestratorCtx)} />}
      </div>
      <div className="lesson">
        <b>{t("out.lesson")}</b>
        <p>{scText(sc.id, "lesson", sc.lesson)}</p>
      </div>
      <OutcomeActions onAction={onAction} />
    </>
  );
}

export function OutcomeActions({ onAction }: { onAction: (a: OutcomeAction) => void }) {
  const { t } = useI18n();
  return (
    <div className="modal-actions">
      <button onClick={() => onAction("retry")}>{t("out.retry")}</button>
      <button className="primary" onClick={() => onAction("reseed")}>
        {t("out.newSeed")}
      </button>
      <button onClick={() => onAction("bench")}>{t("out.benchAll")}</button>
      <button onClick={() => onAction("close")}>{t("out.close")}</button>
    </div>
  );
}
