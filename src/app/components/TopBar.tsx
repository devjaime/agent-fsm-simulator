import type { ModelFamily, ModelProfile } from "../../domain/models";
import { FLEET_SCENARIOS } from "../../domain/fleet";
import { ORCA_SCENARIOS } from "../../domain/orca";
import { SWARM_SCENARIOS } from "../../domain/swarm";
import type { Mode } from "../App";
import { SCENARIOS, type Scenario } from "../../domain/scenarios";
import { scText } from "../../ui/i18n";
import { useI18n } from "../i18n";

export const SPEEDS = [2, 5, 10, 25, 60, 150];
const FAMILIES: ModelFamily[] = ["claude", "openai", "google", "chinese", "hypothetical"];

export type View = "sim" | "lab";

/** Brand and section switch, shared by both sections. */
export function Brand({ view, onView }: { view: View; onView: (v: View) => void }) {
  const { t } = useI18n();
  return (
    <div className="brand">
      <span className="logo">◉→◉</span>
      <div>
        <h1>Agent FSM Simulator</h1>
        <p>{t("app.subtitle")}</p>
      </div>
      <nav className="nav" aria-label={t("nav.label")}>
        <a href="#" id="nav-sim" aria-current={view === "sim" ? "page" : undefined} onClick={(e) => { e.preventDefault(); onView("sim"); }}>
          {t("nav.sim")}
        </a>
        <a href="#citripio" id="nav-lab" aria-current={view === "lab" ? "page" : undefined} onClick={(e) => { e.preventDefault(); onView("lab"); }}>
          {t("nav.lab")} <small>{t("nav.experimental")}</small>
        </a>
      </nav>
    </div>
  );
}

interface Props {
  onView: (v: View) => void;
  /** Scenarios sent from Citripio Lab, shown next to the built-in ones. */
  custom: readonly Scenario[];
  models: ModelProfile[];
  scenarioId: string;
  orchId: string;
  subId: string;
  speed: number;
  playing: boolean;
  mode: Mode;
  /** Fleet only: an LLM dispatcher needs a model; the code queue doesn't. */
  llmDispatcher: boolean;
  onScenario: (id: string) => void;
  onOrch: (id: string) => void;
  onSub: (id: string) => void;
  onSpeed: (n: number) => void;
  onPlay: () => void;
  onStep: () => void;
  onReset: () => void;
  onReseed: () => void;
  onBench: () => void;
  onHelp: () => void;
}

const GROUPS: { key: string; list: readonly { id: string; title: string }[] }[] = [
  { key: "group.solo", list: SCENARIOS },
  { key: "group.fleet", list: FLEET_SCENARIOS },
  { key: "group.swarm", list: SWARM_SCENARIOS },
  { key: "group.orca", list: ORCA_SCENARIOS },
];

/** Labels of the two model pickers in each mode. */
const SEATS: Record<Mode, [string, string]> = {
  solo: ["ctl.orch", "ctl.sub"],
  fleet: ["ctl.dispatcher", "ctl.workers"],
  swarm: ["ctl.swarmOrch", "ctl.swarmAgents"],
  orca: ["ctl.orcaA", "ctl.orcaB"],
};

export function TopBar(p: Props) {
  const { t, toggle } = useI18n();
  const fleet = p.mode === "fleet";
  let n = 0;
  const modelOptions = FAMILIES.map((f) => {
    const ms = p.models.filter((m) => m.family === f);
    return ms.length ? (
      <optgroup key={f} label={t(`group.${f}`)}>
        {ms.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </optgroup>
    ) : null;
  });

  return (
    <header className="topbar">
      <Brand view="sim" onView={p.onView} />
      <div className="controls">
        <label>
          <span>{t("ctl.scenario")}</span>{" "}
          <select id="scenario" value={p.scenarioId} onChange={(e) => p.onScenario(e.target.value)}>
            {(p.custom.length ? [...GROUPS, { key: "group.citripio", list: p.custom }] : GROUPS).map((g) => (
              <optgroup key={g.key} label={t(g.key)}>
                {g.list.map((s) => (
                  <option key={s.id} value={s.id}>
                    {++n}. {scText(s.id, "title", s.title)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {fleet && !p.llmDispatcher ? (
          <label title={t("ctl.queueHint")}>
            <span>{t("ctl.dispatcherQueue")}</span>
          </label>
        ) : (
          <label>
            <span>{t(SEATS[p.mode][0])}</span>{" "}
            <select id="orch-model" value={p.orchId} onChange={(e) => p.onOrch(e.target.value)}>
              {modelOptions}
            </select>
          </label>
        )}
        <label>
          <span>{t(SEATS[p.mode][1])}</span>{" "}
          <select id="sub-model" value={p.subId} onChange={(e) => p.onSub(e.target.value)}>
            <option value="same">{t("ctl.same")}</option>
            {modelOptions}
          </select>
        </label>
        <div className="btn-group">
          <button id="play" className="primary" title="Space" onClick={p.onPlay}>
            {t(p.playing ? "ctl.pause" : "ctl.play")}
          </button>
          <button id="step" title="S" onClick={p.onStep}>
            {t("ctl.step")}
          </button>
          <button id="reset" title="R" onClick={p.onReset}>
            {t("ctl.reset")}
          </button>
          <button id="reseed" title={t("ctl.reseed")} onClick={p.onReseed}>
            🎲
          </button>
        </div>
        <label>
          <span>{t("ctl.speed")}</span>{" "}
          <select id="speed" value={p.speed} onChange={(e) => p.onSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {t("ctl.speedUnit", { n: s })}
              </option>
            ))}
          </select>
        </label>
        <button id="bench" onClick={p.onBench}>
          {t("ctl.bench")}
        </button>
        <button id="help" onClick={p.onHelp}>
          ?
        </button>
        <button id="lang" title={t("lang.title")} onClick={toggle}>
          {t("lang.switch")}
        </button>
      </div>
    </header>
  );
}
