import { findSecrets } from "../../domain/citripio/privacy";
import { providerInfo } from "../../domain/citripio/providers/registry";
import { ProviderError } from "../../domain/citripio/providers/types";
import type { Outgoing } from "../../domain/citripio/session";
import { useI18n } from "../i18n";
import { LabDialog } from "./parts";
import { useLab } from "./useLab";

/** Credentials in what the user wrote, whatever the send options are. */
function useFoundSecrets(kind: "analyze" | "compile"): string[] {
  const { state } = useLab();
  const { draft, spec } = state;
  const text = kind === "compile" ? JSON.stringify(spec) : [draft.input, draft.additionalContext, ...draft.imports.map((f) => f.content)].join("\n");
  return [...new Set(findSecrets(text).map((s) => s.kind))];
}

export function SendToggles({ kind = "analyze", anonymized }: { kind?: "analyze" | "compile"; anonymized?: number }) {
  const { t } = useI18n();
  const { sendOptions: o, setSendOptions } = useLab();
  const found = useFoundSecrets(kind);
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={o.redact} onChange={(e) => setSendOptions({ ...o, redact: e.target.checked })} />
        <span>{t("lab.send.redact")}<small>{t("lab.send.redactHint")}</small></span>
      </label>
      {found.length > 0 && <p className={`note ${o.redact ? "" : "bad-note"}`} role="status">⚠ {t(o.redact ? "lab.send.found" : "lab.send.foundOff", { k: found.join(", ") })}</p>}
      <label className="check">
        <input type="checkbox" checked={o.anonymize} onChange={(e) => setSendOptions({ ...o, anonymize: e.target.checked })} />
        <span>{t("lab.send.anonymize")}{anonymized !== undefined && <small>{t("lab.send.anonymizeHint", { n: anonymized })}</small>}</span>
      </label>
    </>
  );
}

const LOCAL = /^(localhost|127\.|\[::1\])/;

/** Consent for one call: destination, cost and the exact body. Nothing is sent before "Send". */
export function SendDialog({ kind, onSend, onClose }: { kind: "analyze" | "compile"; onSend: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { session, state, sendOptions } = useLab();
  const provider = providerInfo(state.providerId);
  let out: Outgoing | null = null;
  let error = "";
  try {
    out = session.outgoing(kind, sendOptions);
  } catch (e) {
    error = e instanceof ProviderError ? t(`lab.err.${e.code}`) : t("lab.err.unexpected");
  }
  const url = out && new URL(out.url);
  const { model } = session.providerSettings(provider.id);
  return (
    <LabDialog title={t("lab.send.title")} onClose={onClose} wide>
      {out && url ? (
        <>
          <dl className="facts">
            <dt>{t("lab.send.to")}</dt>
            <dd><b>{url.host}</b> · {provider.name}{LOCAL.test(url.hostname) && ` · ${t("lab.send.local")}`}</dd>
            {model && <><dt>{t("lab.send.model")}</dt><dd>{model}</dd></>}
          </dl>
          <p>{t(`lab.send.cost.${provider.cost}`)}</p>
          <SendToggles kind={kind} anonymized={out.anonymized} />
          <p className="hint">{t("lab.send.payload")}</p>
          <pre className="code" tabIndex={0}>{JSON.stringify(out.body, null, 2).replaceAll("\\n", "\n")}</pre>
        </>
      ) : (
        <p className="note bad-note" role="alert">{error}</p>
      )}
      <div className="modal-actions">
        <button onClick={onClose}>{t("lab.cancel")}</button>
        <button className="cta" disabled={!out} onClick={onSend}>{t("lab.send.confirm")}</button>
      </div>
    </LabDialog>
  );
}
