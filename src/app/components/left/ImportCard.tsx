import { useState, type DragEvent } from "react";
import { fmtK } from "../../../domain/engine";
import type { HarnessProfile, HarnessScan } from "../../../domain/harness";
import { useI18n } from "../../i18n";
import { Html } from "../common/controls";

export interface ImportState {
  profile: HarnessProfile | null;
  harnessId: string | null;
  error: string | null;
}

interface Props {
  imp: ImportState;
  onFile: (f: File) => void;
  onPick: (id: string) => void;
  onClear: () => void;
}

export function ImportCard({ imp, onFile, onPick, onClear }: Props) {
  const { t, th } = useI18n();
  const [over, setOver] = useState(false);
  const scan = imp.profile?.harnesses.find((x) => x.harness === imp.harnessId) ?? null;

  if (!imp.profile || !scan) {
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const f = e.dataTransfer.files?.[0];
      if (f) onFile(f);
    };
    return (
      <section className="card import">
        <div className="section-title">{t("imp.title")}</div>
        <Html as="p" className="hint" html={th("imp.hint")} />
        <label
          className={`drop${over ? " over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
        >
          <input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          <span className="drop-btn">{t("imp.load")}</span>
          <small>{t("imp.drop")}</small>
        </label>
        {imp.error && <p className="fail-reason">{t("imp.error", { msg: imp.error })}</p>}
      </section>
    );
  }

  const found = imp.profile.harnesses.filter((x) => x.found);
  return (
    <section className="card import">
      <div className="section-title">{t("imp.title")}</div>
      <Html as="p" className="small" html={th("imp.loaded", { harness: scan.label, host: imp.profile.host })} />
      {found.length > 1 && (
        <label className="ctl">
          <div className="ctl-head">
            <span>{t("imp.pick")}</span>
          </div>
          <select value={scan.harness} onChange={(e) => onPick(e.target.value)}>
            {found.map((x) => (
              <option key={x.harness} value={x.harness}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <Detected scan={scan} />
      <button className="small-btn" onClick={onClear}>
        {t("imp.clear")}
      </button>
    </section>
  );
}

const MAX_NAMES = 14;
const tok = (xs: { tokens: number }[]) => fmtK(xs.reduce((a, b) => a + b.tokens, 0));

function Names({ items }: { items: string[] }) {
  if (!items.length) return <span className="muted">—</span>;
  return (
    <>
      {items.slice(0, MAX_NAMES).flatMap((x, i) => [i ? " " : null, <code key={`${x}-${i}`}>{x}</code>])}
      {items.length > MAX_NAMES && <span className="muted"> +{items.length - MAX_NAMES}</span>}
    </>
  );
}

function Detected({ scan: s }: { scan: HarnessScan }) {
  const { t } = useI18n();
  const hooks = Object.entries(s.hooks).map(([k, v]) => `${k} ×${v}`);
  const rows: [string, string, string[]][] = [
    [t("comp.skills.label"), `${s.skills.length} · ${tok(s.skills)}`, s.skills.map((x) => x.name)],
    [t("comp.mcpServers.label"), `${s.mcpServers.length}`, s.mcpServers],
    [t("comp.plugins.label"), `${s.plugins.length}`, s.plugins],
    [t("comp.agents.label"), `${s.agents.length} · ${tok(s.agents)}`, s.agents.map((x) => x.name)],
    [t("comp.commands.label"), `${s.commands.length} · ${tok(s.commands)}`, s.commands.map((x) => x.name)],
    [t("imp.hooks"), `${hooks.length}`, hooks],
  ];
  return (
    <details className="detected" open>
      <summary>{t("imp.detected")}</summary>
      <dl>
        <dt>
          {t("imp.memory")} <b>{tok(s.memory)}</b>
        </dt>
        <dd>
          {s.memory.length
            ? s.memory.map((m) => (
                <div key={m.name}>
                  <code>{m.name}</code> {fmtK(m.tokens)}
                </div>
              ))
            : "—"}
        </dd>
        {rows.map(([label, count, names]) => (
          <div key={label}>
            <dt>
              {label} <b>{count}</b>
            </dt>
            <dd>
              <Names items={names} />
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
