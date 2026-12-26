import { fmtK, pct } from "../../../domain/engine";
import { layerPasses, type Thinker } from "../../../domain/loop";
import type { LoopTransformer } from "../../../domain/models";
import { useI18n } from "../../i18n";

/** The path of a token through a Loop Transformer. Animated while the agent is thinking. */
export function LoopStrip({ loop, agent }: { loop: LoopTransformer; agent?: Thinker & { state: string; pendingOut?: number } }) {
  const { t } = useI18n();
  const thinking = agent?.state === "planning";
  const marathon = thinking && agent.deepThink;
  return (
    <div className={`loop-strip${thinking ? " on" : ""}${marathon ? " marathon" : ""}`}>
      <div className="loop-title">
        <b>Loop Transformer</b>
        <span className="muted">{t("loop.passes", { layers: loop.prelude + loop.block + loop.coda, passes: layerPasses(loop) })}</span>
      </div>
      <div className="loop-path">
        <div style={{ flexGrow: loop.prelude }}>{t("loop.prelude")}<b>{loop.prelude}</b></div>
        {Array.from({ length: loop.passes }, (_, i) => (
          <div key={i} className="pass" style={{ flexGrow: loop.block }}>
            {t("loop.pass", { n: i + 1 })}<b>{loop.block}</b>
          </div>
        ))}
        <div style={{ flexGrow: loop.coda }}>{t("loop.coda")}<b>{loop.coda}</b></div>
      </div>
      {agent ? (
        <div className="hint">
          {marathon ? t("loop.marathonNow", { tokens: fmtK(agent.pendingOut ?? 0) }) : t("loop.marathons", { n: agent.marathons })}
        </div>
      ) : (
        <div className="hint">{t("loop.desc", { cut: pct(loop.thinkingCut), kv: loop.kvWindow })}</div>
      )}
    </div>
  );
}
