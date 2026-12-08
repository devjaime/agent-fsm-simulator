import type { SimEvent } from "../../../domain/engine";
import { eventText } from "../../format";
import { useI18n } from "../../i18n";

const MAX_ROWS = 150;

interface Props {
  events: readonly SimEvent[];
  /** Which events belong to the current selection (used when "selected only" is on). */
  belongs: (e: SimEvent) => boolean;
  onlySelected: boolean;
  onToggle: (v: boolean) => void;
}

export function EventLog({ events, belongs, onlySelected, onToggle }: Props) {
  const { t } = useI18n();
  const rows = (onlySelected ? events.filter(belongs) : events).slice(-MAX_ROWS).reverse();
  const total = events.length;
  return (
    <div className="log-wrap">
      <div className="section-title">
        <span>{t("log.title")}</span>
        <label className="inline">
          <input type="checkbox" checked={onlySelected} onChange={(e) => onToggle(e.target.checked)} /> <span>{t("log.filter")}</span>
        </label>
      </div>
      <ol id="log">
        {rows.map((e, i) => (
          // Events are append-only, so (total - i) is a stable identity for each row.
          <li key={onlySelected ? `${e.t}-${e.agentId}-${i}` : total - i} className={`ev ${e.kind}`}>
            <time>{e.t}s</time>
            <b>{e.agentName}</b>
            <span>{eventText(e)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
