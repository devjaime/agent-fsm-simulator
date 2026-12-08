import type { FailReason, SimEvent } from "../domain/engine";
import { scText, t } from "../ui/i18n";

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const money = (n: number) => (n < 0.01 && n > 0 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

export function failText(r: FailReason | null): string {
  return r ? t(`fail.${r.code}`, r.params) : t("short.unknown");
}

/** Render an engine event (code + params) in the current language. */
export function eventText(e: SimEvent): string {
  const p = { ...e.params };
  if (e.code.startsWith("fail.")) return t(e.code, p);
  if (e.code === "prompt") return t("ev.prompt", { prompt: scText(String(p.scenario), "prompt", String(p.scenario)) });
  if (e.code === "spawned") p.spec = p.specialist ? t("ev.spec") : "";
  if (typeof p.reason === "string") p.reason = t(`short.${p.reason}`);
  return t(`ev.${e.code}`, p);
}
