import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { redactSecrets } from "../../domain/citripio/privacy";
import { useI18n } from "../i18n";

/** Modal on the native <dialog>: focus trap, Escape and focus return come from the browser. */
export function LabDialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref} className={`lab-dialog${wide ? " wide" : ""}`} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="lab-dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button className="ghost" onClick={onClose} aria-label={t("lab.close")}>✕</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export type Origin = "user" | "imported" | "inferred" | "pending";

/** Says where a point comes from. The symbol keeps it readable without color. */
export function OriginTag({ origin }: { origin: Origin }) {
  const { t } = useI18n();
  const mark = { user: "●", imported: "▤", inferred: "◇", pending: "?" }[origin];
  return <span className={`origin ${origin}`} title={t(`lab.src.${origin}Hint`)}>{mark} {t(`lab.src.${origin}`)}</span>;
}

/** Text that turns into a small editor. Saving an empty value removes the item. */
export function Editable({ value, label, disabled, onSave }: { value: string; label: string; disabled: boolean; onSave: (v: string) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <>
        <span className="item-text">{value}</span>
        {!disabled && <button className="ghost" aria-label={`${t("lab.edit")}: ${value.slice(0, 60)}`} title={t("lab.edit")} onClick={() => setDraft(value)}>✎</button>}
      </>
    );
  }
  const save = () => {
    onSave(draft);
    setDraft(null);
  };
  return (
    <span className="item-editor">
      <textarea
        autoFocus aria-label={label} rows={Math.min(8, Math.ceil(draft.length / 50) + 1)} value={draft} onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.stopPropagation(); setDraft(null); }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
        }}
      />
      <button className="small-btn" onClick={save}>{t("lab.save")}</button>
      <button className="small-btn" onClick={() => setDraft(null)}>{t("lab.cancel")}</button>
    </span>
  );
}

export function download(name: string, content: BlobPart, type = "text/plain;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Copied text leaves the page too, so credentials are removed. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(redactSecrets(text));
    return true;
  } catch {
    return false;
  }
}

/** Reads a text file, or explains why not with a translation key. */
export async function readText(file: File, maxKb: number): Promise<{ text: string } | { error: string; params: Record<string, string | number> }> {
  if (file.size > maxKb * 1024) return { error: "lab.in.tooBig", params: { n: file.name, max: maxKb } };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()) };
  } catch {
    return { error: "lab.in.badFile", params: { n: file.name } };
  }
}

/** A button that opens the file picker. */
export function FileButton({ accept, multiple, disabled, title, onFiles, children }: { accept: string; multiple?: boolean; disabled?: boolean; title?: string; onFiles: (f: File[]) => void; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className="small-btn" disabled={disabled} title={title} onClick={() => input.current!.click()}>{children}</button>
      <input
        ref={input} type="file" accept={accept} multiple={multiple} hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </>
  );
}
