import type { Scenario } from "../../../domain/scenarios";
import { scText } from "../../../ui/i18n";
import { money } from "../../format";
import { useI18n } from "../../i18n";
import { Html } from "../common/controls";

export function MissionCard({ scenario: sc, onReapply }: { scenario: Scenario; onReapply: () => void }) {
  const { t, th } = useI18n();
  const bits = [
    ...Object.entries(sc.setup.settings ?? {}).map(([k, v]) => `${k} = ${v}`),
    ...Object.entries(sc.setup.hooks ?? {}).map(([k, v]) => `hook ${k} = ${v}`),
    ...Object.entries(sc.loadoutOverride ?? {}).map(([k, v]) => `${k} = ${v}`),
  ];
  return (
    <section className="card scenario">
      <div className="section-title">{t("mission.title")}</div>
      <h2>{scText(sc.id, "title", sc.title)}</h2>
      <p className="prompt">“{scText(sc.id, "prompt", sc.prompt)}”</p>
      <div className="stars-goal">
        <span>{t("mission.finish")}</span>
        <span>{t("mission.cost", { v: money(sc.challenge.maxCost) })}</span>
        <span>{t("mission.time", { v: sc.challenge.maxTime })}</span>
      </div>
      <Html as="p" className="muted small" html={th("mission.naive", { bits: bits.join(", ") || t("mission.defaults") })} />
      <button className="small-btn" onClick={onReapply}>
        {t("mission.reapply")}
      </button>
    </section>
  );
}
