import { startupTokens, type HarnessSettings, type Loadout } from "../../../domain/catalog";
import { fmtK, pct } from "../../../domain/engine";
import type { FleetScenario, FleetSettings } from "../../../domain/fleet";
import { scText } from "../../../ui/i18n";
import { money } from "../../format";
import { useI18n } from "../../i18n";
import { Check, Html, Range } from "../common/controls";

const PROSE_RULE_TOKENS = 2_500;

export function FleetMissionCard({ scenario: sc, onReapply }: { scenario: FleetScenario; onReapply: () => void }) {
  const { t, th } = useI18n();
  const bits = Object.entries(sc.setup.fleet ?? {}).map(([k, v]) => `${k} = ${v}`);
  return (
    <section className="card scenario">
      <div className="section-title">{t("mission.title")}</div>
      <h2>{scText(sc.id, "title", sc.title)}</h2>
      <p className="prompt">“{scText(sc.id, "prompt", sc.prompt)}”</p>
      <p className="muted small">{t("fm.tasks", { n: sc.tasks })}</p>
      <div className="stars-goal">
        <span>{t("fm.goalDelivered", { v: pct(sc.challenge.minDelivered) })}</span>
        <span>{t("mission.cost", { v: money(sc.challenge.maxCost) })}</span>
        <span>{t("fm.goalReverts", { v: pct(sc.challenge.maxRevertRate) })}</span>
        <span>{t("mission.time", { v: sc.challenge.maxTime })}</span>
      </div>
      <Html as="p" className="muted small" html={th("mission.naive", { bits: bits.join(", ") || t("mission.defaults") })} />
      <button className="small-btn" onClick={onReapply}>
        {t("mission.reapply")}
      </button>
    </section>
  );
}

export function FleetStartupCard({ scenario, loadout, settings, fleet }: { scenario: FleetScenario; loadout: Loadout; settings: HarnessSettings; fleet: FleetSettings }) {
  const { t, th } = useI18n();
  const prose = fleet.checks === "prose" ? PROSE_RULE_TOKENS : 0;
  const perAgent = startupTokens(loadout, settings, "subagent").total + prose + 1_500;
  const turnsPerMin = Math.floor(scenario.rateLimitTpm / perAgent);
  return (
    <section className="card">
      <div className="section-title">{t("fst.title")}</div>
      <Html as="div" className="startup-total" html={th("fst.perAgent", { tokens: fmtK(perAgent), prose: prose ? t("fst.prose") : "" })} />
      <Html as="div" className="small" html={th("fst.fleet", { n: scenario.tasks, total: fmtK(perAgent * scenario.tasks) })} />
      <div className="muted small">{t("fst.rate", { tpm: fmtK(scenario.rateLimitTpm), n: turnsPerMin })}</div>
      <p className="hint">{t("fst.hint")}</p>
    </section>
  );
}

export function FleetCard({ scenario, fleet, onChange }: { scenario: FleetScenario; fleet: FleetSettings; onChange: (f: FleetSettings) => void }) {
  const { t } = useI18n();
  const set = <K extends keyof FleetSettings>(k: K, v: FleetSettings[K]) => onChange({ ...fleet, [k]: v });
  const check = (k: "atomicClaim" | "leaseTimeout" | "backoff" | "ciTests") => (
    <Check label={t(`fs.${k}`)} hint={t(`fs.${k}.hint`)} checked={fleet[k]} onChange={(v) => set(k, v)} />
  );
  return (
    <section className="card">
      <div className="section-title">{t("fs.title")}</div>
      <div className="ctl">
        <div className="ctl-head">
          <span>{t("fs.dispatcher")}</span>
        </div>
        <select value={fleet.dispatcher} onChange={(e) => set("dispatcher", e.target.value as FleetSettings["dispatcher"])}>
          <option value="queue">{t("fs.dispatcher.queue")}</option>
          <option value="llm">{t("fs.dispatcher.llm")}</option>
        </select>
        <div className="hint">{t("fs.dispatcher.hint")}</div>
      </div>
      <Range
        label={t("fs.concurrency")}
        hint={t("fs.concurrency.hint", { tpm: fmtK(scenario.rateLimitTpm) })}
        value={fleet.concurrency}
        min={5}
        max={300}
        step={5}
        onChange={(v) => set("concurrency", v)}
      />
      {check("atomicClaim")}
      {check("leaseTimeout")}
      <Range
        label={t("fs.maxAttempts")}
        hint={t("fs.maxAttempts.hint")}
        value={fleet.maxAttempts >= 99 ? 11 : fleet.maxAttempts}
        display={fleet.maxAttempts >= 99 ? "∞" : String(fleet.maxAttempts)}
        min={1}
        max={11}
        onChange={(v) => set("maxAttempts", v >= 11 ? 99 : v)}
      />
      {check("backoff")}
      <div className="ctl">
        <div className="ctl-head">
          <span>{t("fs.checks")}</span>
        </div>
        <select value={fleet.checks} onChange={(e) => set("checks", e.target.value as FleetSettings["checks"])}>
          <option value="none">{t("fs.checks.none")}</option>
          <option value="prose">{t("fs.checks.prose")}</option>
          <option value="lint">{t("fs.checks.lint")}</option>
        </select>
        <div className="hint">{t("fs.checks.hint")}</div>
      </div>
      {check("ciTests")}
      <Range label={t("fs.agentMaxTurns")} hint={t("fs.agentMaxTurns.hint")} value={fleet.agentMaxTurns} min={10} max={100} step={5} onChange={(v) => set("agentMaxTurns", v)} />
      <Range label={t("fs.budgetUsd")} hint={t("fs.budgetUsd.hint")} value={fleet.budgetUsd} display={`$${fleet.budgetUsd}`} min={10} max={500} step={10} onChange={(v) => set("budgetUsd", v)} />
    </section>
  );
}
