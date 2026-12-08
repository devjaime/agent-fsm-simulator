import { useEffect, useRef } from "react";
import { FsmView, type FsmSubject } from "../../../ui/fsmView";
import { useAnimationFrame } from "../../useAnimationFrame";
import { useI18n } from "../../i18n";

/** Live state-machine diagram of the selected agent. `runId` changes on every new run. */
export function FsmPanel({ agent, label, runId }: { agent: FsmSubject; label: string; runId: object }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<FsmView | null>(null);

  useEffect(() => {
    view.current = new FsmView(canvas.current!);
  }, []);
  useEffect(() => view.current?.reset(), [runId]);
  useAnimationFrame((now) => view.current?.draw(agent, now));

  return (
    <>
      <div className="section-title">
        <span>{t("fsm.title")}</span> <span className="muted">· {label}</span>
      </div>
      <canvas id="fsm" ref={canvas} />
    </>
  );
}
