import { startupTokens, visibleToolCount, type HarnessSettings, type Loadout } from "../../../domain/catalog";
import { fmtK, pct } from "../../../domain/engine";
import type { ModelProfile } from "../../../domain/models";
import { useI18n } from "../../i18n";
import { Html } from "../common/controls";

interface Props {
  loadout: Loadout;
  settings: HarnessSettings;
  orch: ModelProfile;
  sub: ModelProfile;
}

export function StartupCard({ loadout, settings, orch, sub }: Props) {
  const { t, th } = useI18n();
  const o = startupTokens(loadout, settings, "orchestrator");
  const sb = startupTokens(loadout, settings, "subagent");
  const tools = visibleToolCount(loadout, settings);
  const fill = o.total / orch.contextWindow;
  const items = o.items.filter((i) => i.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  const color = fill > 0.5 ? "#ff6b6b" : fill > 0.2 ? "#fcc419" : "#51cf66";
  return (
    <section className="card">
      <div className="section-title">
        {t("startup.title")} <span className="muted">{t("startup.paid")}</span>
      </div>
      <Html
        as="div"
        className="startup-total"
        html={th("startup.total", { tokens: fmtK(o.total), pct: pct(fill), model: orch.short, window: fmtK(orch.contextWindow) })}
      />
      <div className="bar">
        <div style={{ width: `${Math.min(100, fill * 100)}%`, background: color }} />
      </div>
      <BreakdownList items={items} />
      <div className="muted small">
        {t("startup.sub", { tokens: fmtK(sb.total), pct: pct(sb.total / sub.contextWindow), model: sub.short })}{" "}
        <b className={tools > orch.toolCapacity ? "bad" : ""}>{tools}</b> / {t("startup.capacity", { n: orch.toolCapacity })}
      </div>
    </section>
  );
}

export function BreakdownList({ items }: { items: { key: string; n: number; tokens: number }[] }) {
  const { t } = useI18n();
  return (
    <ul className="breakdown">
      {items.map((i) => (
        <li key={i.key}>
          <span>{t(`st.${i.key}`, { n: i.n })}</span>
          <b>{fmtK(i.tokens)}</b>
        </li>
      ))}
    </ul>
  );
}
