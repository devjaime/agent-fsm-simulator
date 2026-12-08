import type { ModelFamily, ModelProfile } from "../../domain/models";
import { FLEET_SCENARIOS } from "../../domain/fleet";
import { SCENARIOS } from "../../domain/scenarios";
import { scText } from "../../ui/i18n";
import { useI18n } from "../i18n";

export const SPEEDS = [2, 5, 10, 25, 60, 150];
const FAMILIES: ModelFamily[] = ["claude", "openai", "google", "chinese", "hypothetical"];

interface Props {
  models: ModelProfile[];
  scenarioId: string;
  orchId: string;
  subId: string;
  speed: number;
  playing: boolean;
  fleet: boolean;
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

export function TopBar(p: Props) {
  const { t, toggle } = useI18n();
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
      <div className="brand">
        <span className="logo">◉→◉</span>
        <div>
          <h1>Agent FSM Simulator</h1>
          <p>{t("app.subtitle")}</p>
        </div>
      </div>
      <div className="controls">
        <label>
          <span>{t("ctl.scenario")}</span>{" "}
          <select id="scenario" value={p.scenarioId} onChange={(e) => p.onScenario(e.target.value)}>
            <optgroup label={t("group.solo")}>
              {SCENARIOS.map((s, i) => (
                <option key={s.id} value={s.id}>
                  {i + 1}. {scText(s.id, "title", s.title)}
                </option>
              ))}
            </optgroup>
            <optgroup label={t("group.fleet")}>
              {FLEET_SCENARIOS.map((s, i) => (
                <option key={s.id} value={s.id}>
                  {SCENARIOS.length + i + 1}. {scText(s.id, "title", s.title)}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {p.fleet && !p.llmDispatcher ? (
          <label title={t("ctl.queueHint")}>
            <span>{t("ctl.dispatcherQueue")}</span>
          </label>
        ) : (
          <label>
            <span>{t(p.fleet ? "ctl.dispatcher" : "ctl.orch")}</span>{" "}
            <select id="orch-model" value={p.orchId} onChange={(e) => p.onOrch(e.target.value)}>
              {modelOptions}
            </select>
          </label>
        )}
        <label>
          <span>{t(p.fleet ? "ctl.workers" : "ctl.sub")}</span>{" "}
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
