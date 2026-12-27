import { evaluateQuality } from "../../domain/citripio/quality";
import type { UserVerdict } from "../../domain/citripio/types";
import { useI18n } from "../i18n";
import { useLab } from "./useLab";

const VERDICTS: readonly UserVerdict[] = ["yes", "partly", "no"];

export function QualityPanel() {
  const { t } = useI18n();
  const { session, state } = useLab();
  const { spec } = state;
  if (!spec) return <p className="lab-empty">{t("lab.an.empty")}</p>;
  return (
    <div className="quality">
      <p className="hint">{t("lab.ql.intro")}</p>
      <fieldset className="verdict">
        <legend>{t("lab.ql.verdict")}</legend>
        {VERDICTS.map((v) => (
          <button key={v} aria-pressed={spec.userVerdict === v} onClick={() => session.setVerdict(spec.userVerdict === v ? null : v)}>{t(`lab.ql.${v}`)}</button>
        ))}
        <small>{t("lab.ql.verdictHint")}</small>
      </fieldset>
      {evaluateQuality(spec, session.prompt()).map((d) => (
        <section key={d.id} className="lab-section">
          <h3>{t(`lab.qd.${d.id}`)}<span className="count">{t("lab.ql.count", { m: d.met, n: d.judged })}</span></h3>
          <ul>
            {d.criteria.map((c) => {
              const s = c.met === null ? "unknown" : c.met ? "met" : "unmet";
              return (
                <li key={c.id} className={`criterion ${s}`}>
                  <span className="mark" role="img" aria-label={t(`lab.ql.${s}`)} title={t(`lab.ql.${s}`)}>{{ met: "✓", unmet: "✗", unknown: "–" }[s]}</span>
                  <span>{t(`lab.qc.${c.id}`)}{c.evidence.length > 0 && <small>{c.evidence.join(" · ")}</small>}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
