import type { HistoryEntry } from "../../domain/citripio/history";
import { useI18n } from "../i18n";
import { LabDialog } from "./parts";

interface Props {
  enabled: boolean;
  entries: readonly HistoryEntry[];
  onToggle: (on: boolean) => void;
  onOpen: (e: HistoryEntry) => void;
  onClear: () => void;
  onClose: () => void;
}

export function HistoryDialog({ enabled, entries, onToggle, onOpen, onClear, onClose }: Props) {
  const { t, lang } = useI18n();
  return (
    <LabDialog title={t("lab.history")} onClose={onClose}>
      <label className="check">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} />
        <span>{t("lab.hi.toggle")}<small>{t("lab.hi.hint")}</small></span>
      </label>
      {!enabled ? <p className="muted">{t("lab.hi.off")}</p> : entries.length === 0 ? <p className="muted">{t("lab.hi.empty")}</p> : (
        <>
          <ul className="history">
            {entries.map((e) => (
              <li key={e.id}>
                <span><b>{e.spec.primaryIntent || e.spec.originalInput.slice(0, 120)}</b><small>{new Date(e.savedAt).toLocaleString(lang)}</small></span>
                <button className="small-btn" onClick={() => onOpen(e)}>{t("lab.hi.open")}</button>
              </li>
            ))}
          </ul>
          <div className="modal-actions"><button onClick={onClear}>{t("lab.hi.clear")}</button></div>
        </>
      )}
    </LabDialog>
  );
}
