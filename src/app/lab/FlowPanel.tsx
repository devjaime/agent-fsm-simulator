import { useEffect, useMemo, useRef, useState } from "react";
import type { CitripioLimits } from "../../domain/citripio/fsm";
import { FsmView } from "../../ui/fsmView";
import type { CitripioState } from "../../domain/citripio/fsm";
import { useI18n } from "../i18n";
import { useAnimationFrame } from "../useAnimationFrame";
import { CITRIPIO_DIAGRAM, subjectAt } from "./diagram";
import { download } from "./parts";
import { useLab } from "./useLab";

const REPLAY_MS = 700;
const LIMITS: readonly { id: keyof CitripioLimits; max: number }[] = [{ id: "maxClarifications", max: 10 }, { id: "maxRetries", max: 10 }, { id: "maxRegenerations", max: 50 }];

/** Live diagram, event log and replay. The log is capped, so a replay may start mid-way. */
export function FlowPanel() {
  const { t } = useI18n();
  const { session, state } = useLab();
  const { log, limits, startedAt } = state.machine;
  /** Null follows the machine live; a number shows the diagram after that many events. */
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<FsmView<CitripioState> | null>(null);
  const shown = at ?? log.length;
  const subject = useMemo(() => subjectAt(log, shown, String(startedAt)), [log, shown, startedAt]);

  useEffect(() => {
    view.current = new FsmView(canvas.current!, CITRIPIO_DIAGRAM);
  }, []);
  // New events always bring the view back to live.
  useEffect(() => {
    setAt(null);
    setPlaying(false);
  }, [log]);
  useEffect(() => {
    if (!playing || at === null) return;
    const id = setTimeout(() => {
      if (at >= log.length) {
        setPlaying(false);
        setAt(null);
      } else setAt(at + 1);
    }, REPLAY_MS);
    return () => clearTimeout(id);
  }, [playing, at, log.length]);
  useAnimationFrame((now) => view.current?.draw(subject, now));

  const toggle = () => {
    if (!playing && (at === null || at >= log.length)) setAt(0);
    setPlaying(!playing);
  };
  return (
    <div className="flow">
      <canvas ref={canvas} role="img" aria-label={t("lab.fsm.canvas", { s: t(`lab.state.${subject.state}`) })} />
      <div className="replay">
        <button className="small-btn" disabled={!log.length} onClick={toggle}>{t(playing ? "lab.fsm.pause" : "lab.fsm.replay")}</button>
        <input type="range" min={0} max={log.length} value={shown} disabled={!log.length} aria-label={t("lab.fsm.step", { i: shown, n: log.length })} onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} />
        <span className="muted">{at === null ? t("lab.fsm.live") : t("lab.fsm.step", { i: shown, n: log.length })}</span>
      </div>
      <fieldset className="limits">
        <legend>{t("lab.fsm.limits")}</legend>
        {LIMITS.map(({ id, max }) => (
          <label key={id} className="field">
            <span>{t(`lab.fsm.${id}`)}</span>
            <input type="number" min={0} max={max} value={limits[id]} onChange={(e) => session.setLimits({ [id]: Math.min(max, Math.max(0, Math.floor(Number(e.target.value) || 0))) })} />
          </label>
        ))}
      </fieldset>
      <h3>
        {t("lab.fsm.log")}{" "}
        <button className="small-btn" disabled={!log.length} onClick={() => download("citripio-log.json", `${JSON.stringify(log, null, 2)}\n`, "application/json")}>{t("lab.fsm.export")}</button>
      </h3>
      <p className="hint">{t("lab.fsm.logHint")}</p>
      {log.length === 0 ? <p className="muted">{t("lab.fsm.noEvents")}</p> : (
        <ol className="fsm-log">
          {log.map((e, i) => (
            <li key={e.seq} className={i === shown - 1 ? "current" : i >= shown ? "later" : ""}>
              <time>{(e.at / 1000).toFixed(1)}s</time> <code>{e.from} --{e.event}--&gt; {e.to}</code>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
