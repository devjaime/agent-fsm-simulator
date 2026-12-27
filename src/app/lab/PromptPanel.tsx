import { useState } from "react";
import { EXPORTERS, exporterFor, promptFile, redactForExport, type ExportFile } from "../../domain/citripio/exporters";
import { diffLines } from "../../domain/citripio/diff";
import { findSecrets } from "../../domain/citripio/privacy";
import { providerInfo, PROVIDERS } from "../../domain/citripio/providers/registry";
import { estimateTokens } from "../../domain/citripio/text";
import { COMPILE_MODES, type CompileMode, type CompiledPrompt, type IntentSpecification } from "../../domain/citripio/types";
import { useI18n } from "../i18n";
import { copyText, download } from "./parts";
import { useLab } from "./useLab";

const VIEWS = ["markdown", "json", "yaml", "diff", "harness"] as const;
type View = (typeof VIEWS)[number];
const VIEW_NAMES: Partial<Record<View, string>> = { markdown: "Markdown", json: "JSON", yaml: "YAML" };

/** The files each view shows, exactly as they would be downloaded. */
function filesFor(view: View, spec: IntentSpecification, prompt: CompiledPrompt): ExportFile[] {
  const safe = redactForExport(spec, prompt);
  if (view === "json") return exporterFor("generic-json").export(safe.spec, safe.prompt).files.filter((f) => f.path === "intent.json");
  if (view === "yaml") return exporterFor("generic-yaml").export(safe.spec, safe.prompt).files;
  if (view === "harness") return exporterFor(spec.targetHarness).export(safe.spec, safe.prompt).files;
  return [{ path: "PROMPT.md", content: promptFile(safe.spec, safe.prompt), kind: "task", recommended: true }];
}

export function PromptPanel() {
  const { t } = useI18n();
  const { session, state, notify, openExport, openTab, regenerate, sendToSimulator } = useLab();
  const [view, setView] = useState<View>("markdown");
  const [path, setPath] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const { spec, compiled, validation, versions, mode } = state;
  const prompt = session.prompt();
  const engine = (e: string) => (e === "citripio" ? t("lab.pr.byCitripio") : e === "user" ? t("lab.pr.byUser") : PROVIDERS.find((p) => p.id === e)?.name ?? e);

  if (!spec || !prompt) {
    return (
      <aside className="panel lab-output" aria-label={t("lab.pr.title")}>
        <h2 className="section-title">{t("lab.pr.title")}</h2>
        <p className="lab-empty muted">{t("lab.pr.empty")}</p>
      </aside>
    );
  }
  const files = filesFor(view, spec, prompt);
  const file = files.find((f) => f.path === path) ?? files[0];
  const valid = validation?.valid === true;
  const errors = validation?.issues.filter((i) => i.severity === "error") ?? [];
  const warnings = validation?.issues.filter((i) => i.severity === "warning") ?? [];
  const canEdit = session.can("prompt_edited");
  const provider = providerInfo(state.providerId);
  const external = provider.adapter !== null;
  const out = (done: () => void) => {
    done();
    session.markExported();
  };

  return (
    <aside className="panel lab-output" aria-label={t("lab.pr.title")}>
      <h2 className="section-title">
        <span>{t("lab.pr.title")}</span>
        <span className={`tag ${valid ? "ok" : "est"}`} title={valid ? t("lab.pr.validHint") : undefined}>{t(valid ? "lab.pr.valid" : compiled ? "lab.pr.draft" : "lab.pr.live")}</span>
      </h2>
      <p className="hint">{t("lab.pr.by", { e: engine(prompt.engine) })} · {t("lab.pr.size", { n: estimateTokens(prompt.markdown) })}</p>

      <fieldset className="modes">
        <legend>{t("lab.pr.mode")}</legend>
        {COMPILE_MODES.map((m: CompileMode) => (
          <label key={m} className={m === mode ? "on" : ""}>
            <input type="radio" name="lab-mode" checked={m === mode} disabled={session.working || draft !== null} onChange={() => session.setMode(m)} />
            {t(`lab.mode.${m}`)}
          </label>
        ))}
        <small>{t(`lab.modeHint.${mode}`)}</small>
      </fieldset>

      <div className="tabs" role="group" aria-label={t("lab.view.label")}>
        {VIEWS.map((v) => (
          <button key={v} aria-pressed={v === view} disabled={draft !== null} onClick={() => setView(v)}>{VIEW_NAMES[v] ?? t(`lab.view.${v}`)}</button>
        ))}
      </div>

      {view === "harness" && (
        <div className="field-row">
          <label className="field">
            <span>{t("lab.in.target")}</span>
            <select value={spec.targetHarness} onChange={(e) => session.setDraft({ targetHarness: e.target.value })}>
              {EXPORTERS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t("lab.pr.file")}</span>
            <select value={file.path} onChange={(e) => setPath(e.target.value)}>
              {files.map((f) => <option key={f.path} value={f.path}>{f.path} · {t(`lab.kind.${f.kind}`)}</option>)}
            </select>
          </label>
        </div>
      )}

      {draft !== null ? (
        <>
          <textarea className="code editor" aria-label={t("lab.pr.editor")} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="btn-row">
            <button className="cta" onClick={() => { session.editPrompt(draft); setDraft(null); }}>{t("lab.save")}</button>
            <button onClick={() => setDraft(null)}>{t("lab.cancel")}</button>
          </div>
        </>
      ) : view === "diff" ? (
        <>
          <p className="hint">{t("lab.pr.diffHint")}</p>
          <pre className="code diff" tabIndex={0}>
            {diffLines(spec.originalInput, prompt.markdown).map((l, i) => (
              <span key={i} className={l.kind}>{{ same: "  ", add: "+ ", del: "- " }[l.kind]}{l.text}{"\n"}</span>
            ))}
          </pre>
        </>
      ) : (
        <pre className="code" id="lab-prompt" tabIndex={0}>{file.content}</pre>
      )}

      {draft === null && (
        <>
          <div className="btn-row">
            <button className="small-btn" onClick={() => void copyText(file.content).then((ok) => (ok ? out(() => notify(t("lab.copied"))) : notify(t("lab.copyFailed"))))}>{t("lab.copy")}</button>
            <button className="small-btn" onClick={() => out(() => { const n = file.path.split("/").at(-1)!; download(n, file.content); notify(t("lab.downloaded", { n })); })}>{t("lab.download")}</button>
            <button className="small-btn" onClick={openExport}>{t("lab.pr.zip")}</button>
            <button className="small-btn" disabled={!canEdit} onClick={() => { setView("markdown"); setDraft(prompt.markdown); }}>{t("lab.pr.edit")}</button>
            <button className="small-btn" disabled={!session.can("regenerate")} onClick={regenerate}>{external ? t("lab.pr.regenerateWith", { p: provider.name }) : t("lab.pr.regenerate")}</button>
            {versions.length > 1 && (
              <select aria-label={t("lab.pr.version")} value="" disabled={!canEdit} onChange={(e) => session.restore(Number(e.target.value))}>
                <option value="" disabled>{t("lab.pr.restore")}</option>
                {versions.map((v, i) => <option key={i} value={i}>{t("lab.pr.versionItem", { n: i + 1, m: t(`lab.mode.${v.mode}`), e: engine(v.engine) })}</option>)}
              </select>
            )}
          </div>
          <div className="btn-row">
            <button className="small-btn" onClick={() => openTab("compare")}>{t("lab.pr.compare")}</button>
            <button className="small-btn" disabled={!session.can("simulate")} onClick={sendToSimulator}>{t("lab.pr.send")}</button>
          </div>
        </>
      )}
      {findSecrets(prompt.markdown).length > 0 && <p className="note warn-note">{t("lab.pr.redacted")}</p>}
      {errors.length > 0 && <Issues title={t("lab.pr.issues")} issues={errors} open />}
      {warnings.length > 0 && <Issues title={t("lab.pr.notes")} issues={warnings} />}
    </aside>
  );
}

function Issues({ title, issues, open }: { title: string; issues: readonly { code: string; detail: string }[]; open?: boolean }) {
  const { t } = useI18n();
  return (
    <details className="note" open={open}>
      <summary>{title} ({issues.length})</summary>
      <ul>{issues.map((i, n) => <li key={n}><b>{t(`lab.issue.${i.code}`)}</b>{i.detail && i.code !== "intent_unconfirmed" ? `: ${i.detail}` : ""}</li>)}</ul>
    </details>
  );
}
