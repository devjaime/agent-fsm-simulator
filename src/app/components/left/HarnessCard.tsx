import type { HarnessSettings } from "../../../domain/catalog";
import { pct } from "../../../domain/engine";
import { useI18n } from "../../i18n";
import { Check, Range } from "../common/controls";

type Bool = "autoCompact" | "promptCaching" | "toolSearch" | "autoRetryLoop";
type Num = "compactThreshold" | "maxParallel" | "maxTurns" | "budgetUsd";

/** In fleet mode only the context settings apply (the fleet card owns the rest). */
export function HarnessCard({ settings, fleet = false, onChange }: { settings: HarnessSettings; fleet?: boolean; onChange: (s: HarnessSettings) => void }) {
  const { t } = useI18n();
  const set = <K extends keyof HarnessSettings>(k: K, v: HarnessSettings[K]) => onChange({ ...settings, [k]: v });
  const check = (k: Bool) => <Check label={t(`set.${k}`)} hint={t(`set.${k}.hint`)} checked={settings[k]} onChange={(v) => set(k, v)} />;
  const range = (k: Num, min: number, max: number, step: number, fmt: (v: number) => string) => (
    <Range label={t(`set.${k}`)} hint={t(`set.${k}.hint`)} value={settings[k]} min={min} max={max} step={step} display={fmt(settings[k])} onChange={(v) => set(k, v)} />
  );
  return (
    <section className="card">
      <div className="section-title">{t("harness.title")}</div>
      {fleet ? (
        <>
          {check("promptCaching")}
          {check("toolSearch")}
          {check("autoCompact")}
          {range("compactThreshold", 0.5, 0.95, 0.05, pct)}
        </>
      ) : (
        <>
      <div className="ctl">
        <div className="ctl-head">
          <span>{t("del.label")}</span>
        </div>
        <select value={settings.delegation} onChange={(e) => set("delegation", e.target.value as HarnessSettings["delegation"])}>
          <option value="never">{t("del.never")}</option>
          <option value="auto">{t("del.auto")}</option>
          <option value="always">{t("del.always")}</option>
        </select>
        <div className="hint">{t("del.hint")}</div>
      </div>
      {range("maxParallel", 1, 8, 1, String)}
      {check("autoCompact")}
      {range("compactThreshold", 0.5, 0.95, 0.05, pct)}
      {check("promptCaching")}
      {check("toolSearch")}
      {check("autoRetryLoop")}
      {range("maxTurns", 20, 200, 5, String)}
      {range("budgetUsd", 1, 50, 1, (v) => `$${v}`)}
        </>
      )}
    </section>
  );
}
