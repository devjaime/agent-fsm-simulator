import { useState } from "react";
import { comparePrompts, type CompareInput, type Metric } from "../../domain/citripio/compare";
import { seedsFrom } from "../../domain/benchmark";
import { SCENARIOS, type Scenario } from "../../domain/scenarios";
import { scText } from "../../ui/i18n";
import { money } from "../format";
import { useI18n } from "../i18n";
import { useLab } from "./useLab";

const SEEDS = 20;

export type SimulatorSetup = Pick<CompareInput, "model" | "subagentModel" | "loadout" | "settings"> & { seed: number };

interface Props {
  setup: SimulatorSetup;
  scenario: Scenario;
  penalty: number;
  onScenario: (id: string) => void;
  onPenalty: (n: number) => void;
}

function show(m: Metric, v: number | null, na: string): string {
  if (v === null) return na;
  if (m.unit === "usd") return money(v);
  if (m.unit === "seconds") return `${Math.round(v)} s`;
  if (m.unit === "ratio") return `${Math.round(v * 100)}%`;
  if (m.of !== undefined) return `${v} / ${m.of}`;
  return Number.isInteger(v) ? v.toLocaleString("en-US") : v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(1);
}

export function ComparePanel({ setup, scenario, penalty, onScenario, onPenalty }: Props) {
  const { t } = useI18n();
  const { session, state } = useLab();
  const [result, setResult] = useState<{ rows: Metric[]; key: string } | null>(null);
  const { spec, initial } = state;
  const prompt = session.prompt();
  if (!spec || !initial || !prompt) return <p className="lab-empty">{t("lab.an.empty")}</p>;

  const key = JSON.stringify([spec.id, prompt.markdown, scenario.id, penalty, setup]);
  const run = () => {
    const rows = session.simulate(() =>
      comparePrompts({ initial, spec, prompt, scenario, ambiguityPenalty: penalty, seeds: seedsFrom(setup.seed, SEEDS), model: setup.model, subagentModel: setup.subagentModel, loadout: setup.loadout, settings: setup.settings }));
    if (rows) setResult({ rows, key });
  };
  return (
    <div className="compare">
      <p className="hint">{t("lab.cmp.intro", { n: SEEDS })} {t("lab.cmp.longer")}</p>
      <div className="field-row">
        <label className="field">
          <span>{t("lab.cmp.workload")}</span>
          <select value={scenario.id} onChange={(e) => onScenario(e.target.value)}>
            {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{scText(s.id, "title", s.title)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t("lab.cmp.penalty")}: <b>{Math.round(penalty * 100)}%</b></span>
          <input type="range" min={0} max={0.3} step={0.05} value={penalty} onChange={(e) => onPenalty(Number(e.target.value))} />
          <small>{t("lab.cmp.penaltyHint")}</small>
        </label>
      </div>
      <p className="hint">{t("lab.cmp.harness", { m: setup.model.name })}</p>
      <button id="lab-compare" className="cta" disabled={!session.can("simulate")} onClick={run}>{t("lab.cmp.run")}</button>
      {result && (
        <>
          {result.key !== key && <p className="note warn-note" role="status">{t("lab.cmp.stale")}</p>}
          <div className="table-wrap">
            <table className="bench">
              <thead><tr><th>{t("lab.cmp.metric")}</th><th>{t("lab.cmp.a")}</th><th>{t("lab.cmp.b")}</th><th>{t("lab.cmp.origin")}</th></tr></thead>
              <tbody>
                {result.rows.map((m) => (
                  <tr key={m.id} className={`from-${m.origin}`}>
                    <td>{t(`lab.m.${m.id}`)}</td>
                    <td>{show(m, m.a, t("lab.cmp.na"))}</td>
                    <td>{show(m, m.b, t("lab.cmp.na"))}</td>
                    <td><span className={`metric-origin ${m.origin}`}>{t(`lab.or.${m.origin}`)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">{(["deterministic", "estimate", "simulated", "measured"] as const).map((o) => `${t(`lab.or.${o}`)}: ${t(`lab.or.${o}Hint`)}`).join(" · ")}.</p>
        </>
      )}
    </div>
  );
}
