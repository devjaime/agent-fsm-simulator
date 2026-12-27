import { useMemo, useState } from "react";
import { useI18n } from "../i18n";
import { copyText, download, FileButton, readText } from "./parts";
import { SendToggles } from "./SendDialog";
import { useLab } from "./useLab";

const MAX_ANSWER_KB = 2_000;

/** The user carries the request to their own client and brings the answer back. */
export function ManualMode() {
  const { t } = useI18n();
  const { session, state, notify, sendOptions } = useLab();
  const [answer, setAnswer] = useState("");
  const { draft } = state;
  // The request depends on nothing else, and building it for every keystroke elsewhere is wasteful.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const request = useMemo(() => (draft.input.trim() ? session.manualText(sendOptions) : ""), [draft, sendOptions, session]);

  const load = async ([f]: File[]) => {
    if (!f) return;
    const r = await readText(f, MAX_ANSWER_KB);
    if ("error" in r) notify(t(r.error, r.params));
    else setAnswer(r.text);
  };

  return (
    <section className="manual" aria-label={t("lab.manual.title")}>
      <p>{t("lab.manual.intro")}</p>
      {!request && <p className="note">{t("lab.manual.empty")}</p>}
      <ol>
        <li>
          {t("lab.manual.s1")}
          <SendToggles />
          <textarea readOnly rows={5} aria-label={t("lab.manual.request")} value={request} />
        </li>
        <li>
          {t("lab.manual.s2")}
          <div className="btn-row">
            <button className="small-btn" disabled={!request} onClick={() => void copyText(request).then((ok) => notify(t(ok ? "lab.copied" : "lab.copyFailed")))}>{t("lab.copy")}</button>
            <button className="small-btn" disabled={!request} onClick={() => download("citripio-request.md", request)}>{t("lab.download")}</button>
          </div>
        </li>
        <li>
          {t("lab.manual.s3")}
          <textarea rows={5} aria-label={t("lab.manual.answer")} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <div className="btn-row">
            <FileButton accept=".json,.txt,.md" onFiles={(f) => void load(f)}>{t("lab.manual.load")}</FileButton>
          </div>
        </li>
      </ol>
      <button className="cta" disabled={!request || !answer.trim()} onClick={() => session.importAnswer(answer, sendOptions) && setAnswer("")}>
        {t("lab.manual.import")}
      </button>
    </section>
  );
}
