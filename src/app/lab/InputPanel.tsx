import { useEffect, useRef, useState } from "react";
import { EXAMPLES } from "../../domain/citripio/examples";
import { EXPORTERS } from "../../domain/citripio/exporters";
import { findSecrets } from "../../domain/citripio/privacy";
import { isConfigured, providerInfo, PROVIDERS } from "../../domain/citripio/providers/registry";
import { TASK_TYPES } from "../../domain/citripio/types";
import { getLang } from "../../ui/i18n";
import { useI18n } from "../i18n";
import { ManualMode } from "./ManualMode";
import { FileButton, readText } from "./parts";
import { useLab } from "./useLab";

const LANGUAGES = [["es", "Español"], ["en", "English"], ["pt", "Português"], ["fr", "Français"], ["de", "Deutsch"], ["it", "Italiano"]] as const;
const MAX_ATTACH_KB = 100;
const MAX_PACKAGE_KB = 5_000;
const KNOWN_TYPES: readonly string[] = ["auto", ...TASK_TYPES];

export function InputPanel() {
  const { t } = useI18n();
  const { session, state, notify, analyze, openConnect } = useLab();
  const { draft, providerId, machine } = state;
  const provider = providerInfo(providerId);
  const working = session.working;
  const ready = isConfigured(provider, session.providerSettings(providerId));
  const custom = !KNOWN_TYPES.includes(draft.taskType) || draft.taskType === "custom";
  const secrets = findSecrets([draft.input, draft.additionalContext, ...draft.imports.map((f) => f.content)].join("\n"));

  const attach = async (files: File[]) => {
    for (const f of files) {
      if (!/\.(txt|md|markdown|json)$/i.test(f.name)) {
        notify(t("lab.in.badType", { n: f.name }));
        continue;
      }
      const r = await readText(f, MAX_ATTACH_KB);
      if ("error" in r) notify(t(r.error, r.params));
      else session.setDraft({ imports: [...session.getState().draft.imports, { name: f.name, content: r.text }] });
    }
  };
  const open = async ([f]: File[]) => {
    if (!f) return;
    if (f.size > MAX_PACKAGE_KB * 1024) return notify(t("lab.in.tooBig", { n: f.name, max: MAX_PACKAGE_KB }));
    await session.importFile(new Uint8Array(await f.arrayBuffer()));
  };

  return (
    <aside className="panel lab-input" aria-label={t("lab.in.title")}>
      <h2 className="section-title">{t("lab.in.title")}</h2>
      <label className="field">
        <span>{t("lab.in.text")}</span>
        <textarea
          id="lab-input" rows={6} value={draft.input} placeholder={t("lab.in.placeholder")} disabled={working}
          onChange={(e) => session.setDraft({ input: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && provider.id !== "manual" && ready && analyze()}
        />
      </label>
      <Dictation disabled={working} />
      <label className="field">
        <span>{t("lab.in.demo")}</span>
        <select value="" disabled={working} onChange={(e) => session.setDraft({ input: EXAMPLES.find((x) => x.id === e.target.value)!.input, additionalContext: "", imports: [], language: "auto", taskType: "auto" })}>
          <option value="" disabled>{t("lab.in.demoPick")}</option>
          {EXAMPLES.map((x) => <option key={x.id} value={x.id}>{x.input}</option>)}
        </select>
      </label>
      {secrets.length > 0 && <p className="note warn-note" role="status">⚠ {t("lab.in.secrets", { k: [...new Set(secrets.map((s) => s.kind))].join(", ") })}</p>}

      <div className="field-row">
        <label className="field">
          <span>{t("lab.in.type")}</span>
          <select value={custom ? "custom" : draft.taskType} disabled={working} onChange={(e) => session.setDraft({ taskType: e.target.value })}>
            {KNOWN_TYPES.map((x) => <option key={x} value={x}>{t(`lab.type.${x}`)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t("lab.in.language")}</span>
          <select value={draft.language} disabled={working} onChange={(e) => session.setDraft({ language: e.target.value })}>
            <option value="auto">{t("lab.in.auto")}</option>
            {LANGUAGES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>
      {custom && (
        <label className="field">
          <span>{t("lab.in.customType")}</span>
          <input type="text" maxLength={80} disabled={working} value={draft.taskType === "custom" ? "" : draft.taskType} onChange={(e) => session.setDraft({ taskType: e.target.value || "custom" })} />
        </label>
      )}
      {providerId === "offline" && !["auto", "es", "en"].includes(draft.language) && <p className="note warn-note">{t("lab.in.languageHint")}</p>}

      <label className="field">
        <span>{t("lab.in.context")}</span>
        <textarea rows={3} value={draft.additionalContext} disabled={working} onChange={(e) => session.setDraft({ additionalContext: e.target.value })} />
        <small>{t("lab.in.contextHint")}</small>
      </label>
      {draft.imports.length > 0 && (
        <ul className="attachments">
          {draft.imports.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <span>▤ {f.name}</span>
              <button className="ghost" disabled={working} aria-label={`${t("lab.remove")}: ${f.name}`} onClick={() => session.setDraft({ imports: draft.imports.filter((_, j) => j !== i) })}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <div className="btn-row">
        <FileButton accept=".txt,.md,.markdown,.json" multiple disabled={working} onFiles={(f) => void attach(f)}>{t("lab.in.attach")}</FileButton>
        <FileButton accept=".zip,.json" disabled={working} title={t("lab.in.openHint")} onFiles={(f) => void open(f)}>{t("lab.in.open")}</FileButton>
      </div>

      <div className="field-row">
        <label className="field">
          <span>{t("lab.in.provider")}</span>
          <select value={providerId} disabled={working} onChange={(e) => session.setProvider(e.target.value)}>
            {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t("lab.in.target")}</span>
          <select value={draft.targetHarness} onChange={(e) => session.setDraft({ targetHarness: e.target.value })}>
            {EXPORTERS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      </div>
      <p className="hint">{t("lab.in.providerHint")}</p>

      {provider.id === "manual" ? (
        <ManualMode />
      ) : working ? (
        <button className="cta" onClick={() => session.cancel()}>{t("lab.cancel")}</button>
      ) : ready ? (
        <>
          <button id="lab-analyze" className="cta" disabled={!draft.input.trim()} onClick={analyze}>
            {t(state.spec ? "lab.in.again" : "lab.in.analyze")}
          </button>
          {state.spec && machine.state !== "ERROR" && <p className="hint">{t("lab.in.againHint")}</p>}
        </>
      ) : (
        <button className="cta" onClick={openConnect}>{t("lab.in.configure", { p: provider.name })}</button>
      )}
      {providerId === "offline" && (
        <details className="note">
          <summary>{t("lab.offline.title")}</summary>
          <p>{t("lab.offline.body")}</p>
        </details>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------- dictation

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const speech = (): (new () => Recognition) | undefined => {
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** Only rendered where the browser can do it, and it starts only when asked. */
function Dictation({ disabled }: { disabled: boolean }) {
  const { t } = useI18n();
  const { session, notify } = useLab();
  const [active, setActive] = useState<Recognition | null>(null);
  const current = useRef<Recognition | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const Speech = speech();
  if (!Speech) return null;

  const start = () => {
    const r = new Speech();
    const { language } = session.getState().draft;
    r.lang = language === "auto" ? getLang() : language;
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      const heard = Array.from(e.results).slice(e.resultIndex).map((x) => x[0].transcript.trim()).join(" ");
      session.setDraft({ input: `${session.getState().draft.input} ${heard}`.trim() });
    };
    r.onerror = (e) => notify(t("lab.voice.error", { e: e.error }));
    r.onend = () => {
      current.current = null;
      setActive(null);
    };
    current.current = r;
    setActive(r);
    r.start();
  };
  return (
    <div className="dictation">
      <button className="small-btn" aria-pressed={active !== null} disabled={disabled && !active} onClick={() => (active ? active.stop() : start())}>
        {t(active ? "lab.voice.stop" : "lab.voice.start")}
      </button>
      <small className="muted">{t("lab.voice.notice")}</small>
    </div>
  );
}
