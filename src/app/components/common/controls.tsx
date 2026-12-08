import type { ReactNode } from "react";

/** Dictionary text that carries its own inline markup. Only pass strings built by `th()`. */
export function Html({ html, as: Tag = "span", className }: { html: string; as?: "span" | "p" | "div"; className?: string }) {
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

interface RangeProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  hint?: ReactNode;
  title?: string;
  disabled?: boolean;
  onChange: (v: number) => void;
}

export function Range({ label, value, min, max, step = 1, display, hint, title, disabled, onChange }: RangeProps) {
  return (
    <div className="ctl" title={title}>
      <div className="ctl-head">
        <span>{label}</span>
        <b>{display ?? value}</b>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Check({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check" title={hint}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />{" "}
      <span>
        {label}
        <small>{hint}</small>
      </span>
    </label>
  );
}

export function SpecsTag({ specs, label }: { specs: string; label: string }) {
  return <span className={`tag ${specs === "official" ? "ok" : "est"}`}>{label}</span>;
}
