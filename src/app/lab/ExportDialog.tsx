import { useMemo, useState } from "react";
import { exporterFor, taskName, type ExportFile } from "../../domain/citripio/exporters";
import { buildPackage, PACKAGE_HARNESSES, PACKAGE_ROOT, packageFiles, REQUIRED_FILES } from "../../domain/citripio/package";
import type { CompiledPrompt, HarnessTarget, IntentSpecification } from "../../domain/citripio/types";
import { useI18n } from "../i18n";
import { download, LabDialog } from "./parts";
import { useLab } from "./useLab";

const OPTIONS: readonly HarnessTarget[] = [...PACKAGE_HARNESSES, "agent-skills"];

export function ExportDialog({ spec, prompt, onClose }: { spec: IntentSpecification; prompt: CompiledPrompt; onClose: () => void }) {
  const { t } = useI18n();
  const { session, state, notify } = useLab();
  const target = OPTIONS.find((h) => h === spec.targetHarness);
  const [harnesses, setHarnesses] = useState<readonly HarnessTarget[]>(target ? [target] : []);
  // Only what the user changed; everything else follows each file's recommendation.
  const [changed, setChanged] = useState<Readonly<Record<string, boolean>>>({});
  const [preview, setPreview] = useState<string | null>(null);
  const files = useMemo(() => packageFiles({ spec, prompt, harnesses }), [spec, prompt, harnesses]);
  const required = (f: ExportFile) => REQUIRED_FILES.includes(f.path);
  const isOn = (f: ExportFile) => required(f) || (changed[f.path] ?? f.recommended);
  const selected = files.filter(isOn);
  const shown = files.find((f) => f.path === preview);

  const save = () => {
    const bytes = buildPackage({ spec, prompt, harnesses, createdAt: new Date().toISOString() }, new Set(selected.map((f) => f.path)));
    const name = `${taskName(spec)}.zip`;
    download(name, bytes, "application/zip");
    session.markExported();
    notify(t("lab.downloaded", { n: name }));
    onClose();
  };

  return (
    <LabDialog title={t("lab.ex.title")} onClose={onClose} wide>
      <p className="muted">{t("lab.ex.experimental")}</p>
      {!state.validation?.valid && <p className="note warn-note">{t("lab.ex.draft")}</p>}
      <fieldset className="checks">
        <legend>{t("lab.ex.harnesses")}</legend>
        {OPTIONS.map((h) => (
          <label key={h}>
            <input type="checkbox" checked={harnesses.includes(h)} onChange={(e) => setHarnesses(e.target.checked ? [...harnesses, h] : harnesses.filter((x) => x !== h))} /> {exporterFor(h).name}
          </label>
        ))}
      </fieldset>
      <fieldset className="file-list">
        <legend>{t("lab.ex.files")} · {PACKAGE_ROOT}/</legend>
        <ul>
          <li><label><input type="checkbox" checked disabled /> manifest.json <small>{t("lab.kind.manifest")} · {t("lab.ex.required")}</small></label></li>
          {files.map((f) => (
            <li key={f.path}>
              <label>
                <input type="checkbox" checked={isOn(f)} disabled={required(f)} onChange={(e) => setChanged({ ...changed, [f.path]: e.target.checked })} /> {f.path}{" "}
                <small>{t(`lab.kind.${f.kind}`)}{required(f) && ` · ${t("lab.ex.required")}`}</small>
              </label>
              <button className="ghost" aria-pressed={preview === f.path} aria-label={`${t("lab.ex.preview")}: ${f.path}`} onClick={() => setPreview(preview === f.path ? null : f.path)}>👁</button>
            </li>
          ))}
        </ul>
      </fieldset>
      {shown && <pre className="code" tabIndex={0}>{shown.content}</pre>}
      <p className="hint">{t("lab.ex.optin")}</p>
      <div className="modal-actions">
        <button onClick={onClose}>{t("lab.cancel")}</button>
        <button id="lab-download-zip" className="cta" onClick={save}>{t("lab.ex.download", { n: selected.length + 1 })}</button>
      </div>
    </LabDialog>
  );
}
