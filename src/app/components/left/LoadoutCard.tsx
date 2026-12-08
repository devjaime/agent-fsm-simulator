import { COMPONENTS, type Hooks, type Loadout } from "../../../domain/catalog";
import type { Scenario } from "../../../domain/scenarios";
import { useI18n } from "../../i18n";
import { Check, Range } from "../common/controls";

const HOOKS: (keyof Hooks)[] = ["loopGuard", "contextMonitor", "safetyGuard"];

export function LoadoutCard({ scenario, loadout, onChange }: { scenario: Scenario; loadout: Loadout; onChange: (l: Loadout) => void }) {
  const { t } = useI18n();
  const measured = loadout.measured;
  return (
    <section className="card">
      <div className="section-title">
        {t("loadout.title")} <span className="muted">{t("loadout.sub")}</span>
      </div>
      {COMPONENTS.map((c) => {
        const fixed = !measured && scenario.loadoutOverride?.[c.key] !== undefined;
        const fromScan = Boolean(measured) && c.key !== "mods";
        const note = t(`comp.${c.key}.note`);
        return (
          <Range
            key={c.key}
            label={t(`comp.${c.key}.label`)}
            title={note}
            value={loadout[c.key]}
            min={0}
            max={Math.max(c.max, loadout[c.key])}
            disabled={fixed || fromScan}
            hint={
              <>
                {note}
                {fixed && <i> {t("loadout.fixed")}</i>}
                {fromScan && (
                  <i>
                    {" "}
                    {t("imp.measured")}: {measured!.harness}
                  </i>
                )}
              </>
            }
            onChange={(v) => onChange({ ...loadout, [c.key]: v })}
          />
        );
      })}
      {HOOKS.map((key) => (
        <Check
          key={key}
          label={t(`hook.${key}.label`)}
          hint={t(`hook.${key}.hint`)}
          checked={loadout.hooks[key]}
          onChange={(v) => onChange({ ...loadout, hooks: { ...loadout.hooks, [key]: v } })}
        />
      ))}
    </section>
  );
}
