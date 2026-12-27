import { useEffect, useRef, useState } from "react";
import { disconnectCompanion } from "../../domain/citripio/providers/http";
import { isConfigured, providerInfo, PROVIDERS, type ProviderInfo } from "../../domain/citripio/providers/registry";
import { ProviderError, type ProviderSettings } from "../../domain/citripio/providers/types";
import { useI18n } from "../i18n";
import { LabDialog } from "./parts";
import { useLab } from "./useLab";

/** What this session knows about a connection. Kept by the page, never stored. */
export type Connection =
  | { state: "checking" }
  | { state: "ok"; models: string[] }
  | { state: "uncheckable" }
  | { state: "failed"; code: string; detail: string };
export type Connections = Readonly<Record<string, Connection | undefined>>;

interface Props {
  connections: Connections;
  onConnection: (id: string, c: Connection | undefined) => void;
  onClose: () => void;
}

const CAPS = ["analyze", "compile", "structuredOutput", "sendsData"] as const;

export function ConnectDialog({ connections, onConnection, onClose }: Props) {
  const { t } = useI18n();
  const { session, state } = useLab();
  const [id, setId] = useState<string>(state.providerId);
  const p = providerInfo(id);
  const settings = session.providerSettings(id);
  const configured = isConfigured(p, settings);
  const connection = connections[id];
  const stateKey = !p.adapter ? (p.id === "manual" ? "manual" : "builtin") : !configured ? "missing" : connection?.state ?? "unchecked";
  const caps = session.provider(id).capabilities;
  const fact = (key: string, value: string) => <><dt>{t(key)}</dt><dd>{value}</dd></>;

  return (
    <LabDialog title={t("lab.connect")} onClose={onClose} wide>
      <p>{t("lab.co.intro")}</p>
      <div className="connect">
        <ul className="provider-list">
          {PROVIDERS.map((x) => (
            <li key={x.id}>
              <button aria-pressed={x.id === id} onClick={() => setId(x.id)}>
                {x.name}
                {x.id === state.providerId && <small>{t("lab.co.using")}</small>}
              </button>
            </li>
          ))}
        </ul>
        <section className="provider" aria-label={p.name}>
          <h3>{p.name}</h3>
          <p>{t(`lab.co.note.${p.id}`)}</p>
          <dl className="facts">
            <dt>{t("lab.co.state")}</dt>
            <dd role="status">
              <span className={`conn ${stateKey}`}>{t(`lab.co.state.${stateKey}`)}</span>
              {connection?.state === "ok" && configured && connection.models.length > 0 && ` · ${t("lab.co.models", { n: connection.models.length })}`}
              {connection?.state === "failed" && configured && <> · {t(`lab.err.${connection.code}`)} {connection.detail}</>}
            </dd>
            {fact("lab.co.auth", t(`lab.co.auth.${p.auth}`))}
            {fact("lab.co.sub", t(`lab.co.sub.${p.subscription}`))}
            {fact("lab.co.needsKey", t(`lab.co.needsKey.${p.auth === "api-key" ? "yes" : p.auth === "optional-key" ? "optional" : "no"}`))}
            {fact("lab.co.cost", t(`lab.co.cost.${p.cost}`))}
            {fact("lab.co.browser", t(`lab.co.browser.${p.browser}`))}
            {fact("lab.co.local", t(`lab.co.local.${p.local ? "yes" : "no"}`))}
            {fact("lab.co.caps", CAPS.filter((c) => caps[c]).map((c) => t(`lab.co.cap.${c}`)).join(", "))}
          </dl>
          {p.adapter && <p className="hint">{t("lab.co.capsHint")}</p>}
          {p.docs && <p><a href={p.docs} target="_blank" rel="noreferrer">{t("lab.co.docs")} ↗</a></p>}
          {p.adapter && <Setup key={id} p={p} settings={settings} configured={configured} connection={connection} onConnection={(c) => onConnection(id, c)} />}
          <div className="modal-actions">
            <button className="cta" disabled={id === state.providerId || session.working} onClick={() => session.setProvider(id)}>{t(id === state.providerId ? "lab.co.using" : "lab.co.use")}</button>
          </div>
        </section>
      </div>
      <p className="note">
        {t("lab.co.keys")}{" "}
        <button className="small-btn" onClick={() => { session.forgetKeys(); PROVIDERS.forEach((x) => onConnection(x.id, undefined)); }}>{t("lab.co.forget")}</button>
      </p>
    </LabDialog>
  );
}

function Setup({ p, settings, configured, connection, onConnection }: { p: ProviderInfo; settings: ProviderSettings; configured: boolean; connection?: Connection; onConnection: (c: Connection | undefined) => void }) {
  const { t } = useI18n();
  const { session, notify } = useLab();
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const failed = (e: unknown): Connection =>
    e instanceof ProviderError ? { state: "failed", code: e.code, detail: e.detail } : { state: "failed", code: "unexpected", detail: "" };

  const change = (patch: Partial<ProviderSettings>) => {
    running.current?.abort();
    session.setProviderSettings(p.id, patch);
    onConnection(undefined);
  };
  const verify = async () => {
    const run = (running.current = new AbortController());
    onConnection({ state: "checking" });
    let result: Connection;
    try {
      const r = await session.provider(p.id).check!(run.signal);
      result = r.verified ? { state: "ok", models: r.models } : { state: "uncheckable" };
    } catch (e) {
      result = failed(e);
    }
    onConnection(run.signal.aborted ? undefined : result);
  };
  const disconnect = async () => {
    try {
      await disconnectCompanion(settings.baseUrl, settings.apiKey);
      session.setProviderSettings(p.id, { apiKey: "" });
      onConnection(undefined);
      notify(t("lab.co.disconnected"));
    } catch (e) {
      onConnection(failed(e));
    }
  };

  const hasUrl = !["openai", "anthropic", "gemini"].includes(p.id);
  const hasKey = p.auth !== "none";
  const hasModel = p.id !== "codex";
  const models = connection?.state === "ok" ? connection.models : [];
  return (
    <form className="setup" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (configured) void verify(); }}>
      {hasUrl && (
        <label className="field">
          <span>{t("lab.co.url")}</span>
          <input type="url" value={settings.baseUrl} spellCheck={false} placeholder="https://…" onChange={(e) => change({ baseUrl: e.target.value })} />
        </label>
      )}
      {hasKey && (
        <label className="field">
          <span>{t(p.auth === "companion-token" ? "lab.co.token" : "lab.co.key")}</span>
          <input type="password" value={settings.apiKey} autoComplete="off" spellCheck={false} onChange={(e) => change({ apiKey: e.target.value })} />
        </label>
      )}
      {hasModel && (
        <label className="field">
          <span>{t("lab.co.model")}</span>
          <input type="text" list="lab-models" value={settings.model} spellCheck={false} onChange={(e) => session.setProviderSettings(p.id, { model: e.target.value })} />
          <datalist id="lab-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
        </label>
      )}
      <div className="btn-row">
        <button className="small-btn" disabled={!configured || connection?.state === "checking"}>{t("lab.co.verify")}</button>
        {p.id === "codex" && <button type="button" className="small-btn" disabled={!configured} onClick={() => void disconnect()}>{t("lab.co.disconnect")}</button>}
      </div>
      <p className="hint">{t("lab.co.verifyHint")}</p>
    </form>
  );
}
