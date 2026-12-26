import { fmtK } from "../../../domain/engine";
import type { ModelProfile } from "../../../domain/models";
import { useI18n } from "../../i18n";
import { SpecsTag } from "../common/controls";
import { LoopStrip } from "../common/LoopStrip";

type NumericField =
  | "contextWindow" | "maxOutput" | "priceIn" | "priceOut" | "speed"
  | "reliability" | "loopTendency" | "delegationSkill" | "qualityHorizon" | "toolCapacity";

const FIELDS: [NumericField, number][] = [
  ["contextWindow", 1000], ["maxOutput", 1000], ["priceIn", 0.05], ["priceOut", 0.05], ["speed", 5],
  ["reliability", 0.01], ["loopTendency", 0.01], ["delegationSkill", 0.01], ["qualityHorizon", 1000], ["toolCapacity", 5],
];

export function ModelLab({ model, onEdit }: { model: ModelProfile; onEdit: (m: ModelProfile) => void }) {
  const { t } = useI18n();
  const lc = model.longContext;
  return (
    <details className="card lab">
      <summary className="section-title">
        {t("lab.title")} — {model.name} <SpecsTag specs={model.specs} label={t(`specs.${model.specs}`)} />
      </summary>
      <p className="hint">{model.source}</p>
      {lc && <p className="hint">{t("lab.longctx", { n: fmtK(lc.above), in: lc.priceIn, out: lc.priceOut })}</p>}
      {model.loop && <LoopStrip loop={model.loop} />}
      <p className="hint">{t("lab.hint")}</p>
      <div className="lab-grid">
        {FIELDS.map(([key, step]) => (
          <label key={`${model.id}-${key}`}>
            <span>{t(`f.${key}`)}</span>
            <input
              type="number"
              step={step}
              defaultValue={model[key]}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) onEdit({ ...model, [key]: v });
              }}
            />
          </label>
        ))}
      </div>
    </details>
  );
}
