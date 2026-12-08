import type { BenchRow } from "../domain/benchmark";
import { COMPONENTS, startupTokens, visibleToolCount, type HarnessSettings, type Loadout } from "../domain/catalog";
import { fmtK, grade, pct, type Agent, type FailReason, type SimEvent, type Simulation } from "../domain/engine";
import type { HarnessProfile, HarnessScan } from "../domain/harness";
import { priceFor, type ModelProfile } from "../domain/models";
import type { Scenario } from "../domain/scenarios";
import { scText, t } from "./i18n";
import { STATE_COLORS } from "./theme";

export const h = (html: string): HTMLElement => {
  const tpl = document.createElement("template");
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild as HTMLElement;
};

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (n: number) => (n < 0.01 && n > 0 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

export function failText(r: FailReason | null): string {
  return r ? t(`fail.${r.code}`, r.params) : t("short.unknown");
}

export function eventText(e: SimEvent): string {
  const p = { ...e.params };
  if (e.code.startsWith("fail.")) return t(e.code, p);
  if (e.code === "prompt") return t("ev.prompt", { prompt: scText(String(p.scenario), "prompt", String(p.scenario)) });
  if (e.code === "spawned") p.spec = p.specialist ? t("ev.spec") : "";
  if (typeof p.reason === "string") p.reason = t(`short.${p.reason}`);
  return t(`ev.${e.code}`, p);
}

function specsTag(m: ModelProfile): string {
  const cls = m.specs === "official" ? "ok" : "est";
  return `<span class="tag ${cls}">${t(`specs.${m.specs}`)}</span>`;
}

// ------------------------------------------------------------------ left panel

export interface LeftPanelHandlers {
  onLoadout(l: Loadout): void;
  onSettings(s: HarnessSettings): void;
  onModelEdit(m: ModelProfile): void;
  onReapplySetup(): void;
  onImportFile(f: File): void;
  onPickHarness(id: string): void;
  onClearImport(): void;
}

export interface ImportView {
  profile: HarnessProfile | null;
  harnessId: string | null;
  error: string | null;
}

export function renderLeftPanel(
  root: HTMLElement,
  sc: Scenario,
  loadout: Loadout,
  settings: HarnessSettings,
  orch: ModelProfile,
  sub: ModelProfile,
  imp: ImportView,
  on: LeftPanelHandlers,
): void {
  root.innerHTML = "";
  const setupBits = [
    ...Object.entries(sc.setup.settings ?? {}).map(([k, v]) => `${k} = ${v}`),
    ...Object.entries(sc.setup.hooks ?? {}).map(([k, v]) => `hook ${k} = ${v}`),
    ...Object.entries(sc.loadoutOverride ?? {}).map(([k, v]) => `${k} = ${v}`),
  ];

  root.append(h(`
    <section class="card scenario">
      <div class="section-title">${t("mission.title")}</div>
      <h2>${esc(scText(sc.id, "title", sc.title))}</h2>
      <p class="prompt">“${esc(scText(sc.id, "prompt", sc.prompt))}”</p>
      <div class="stars-goal">
        <span>${t("mission.finish")}</span><span>${t("mission.cost", { v: money(sc.challenge.maxCost) })}</span><span>${t("mission.time", { v: sc.challenge.maxTime })}</span>
      </div>
      <p class="muted small">${t("mission.naive", { bits: esc(setupBits.join(", ") || t("mission.defaults")) })}</p>
      <button class="small-btn" id="reapply">${t("mission.reapply")}</button>
    </section>`));
  root.querySelector<HTMLButtonElement>("#reapply")!.onclick = on.onReapplySetup;

  root.append(renderImportCard(imp, on));

  const startup = h(`<section class="card"><div class="section-title">${t("startup.title")} <span class="muted">${t("startup.paid")}</span></div><div id="startup"></div></section>`);
  root.append(startup);
  const updateStartup = () => renderStartup(startup.querySelector("#startup")!, loadout, settings, orch, sub);
  updateStartup();

  // Loadout
  const measured = Boolean(loadout.measured);
  const lo = h(`<section class="card"><div class="section-title">${t("loadout.title")} <span class="muted">${t("loadout.sub")}</span></div></section>`);
  for (const c of COMPONENTS) {
    const fixed = !measured && sc.loadoutOverride?.[c.key] !== undefined;
    const locked = fixed || (measured && c.key !== "mods");
    const note = t(`comp.${c.key}.note`);
    const r = h(`
      <div class="ctl" title="${esc(note)}">
        <div class="ctl-head"><span>${t(`comp.${c.key}.label`)}</span><b data-v>${loadout[c.key]}</b></div>
        <input type="range" min="0" max="${Math.max(c.max, loadout[c.key])}" value="${loadout[c.key]}" ${locked ? "disabled" : ""}/>
        <div class="hint">${esc(note)}${fixed ? ` <i>${t("loadout.fixed")}</i>` : measured && c.key !== "mods" ? ` <i>${t("imp.measured")}: ${esc(loadout.measured!.harness)}</i>` : ""}</div>
      </div>`);
    const input = r.querySelector("input")!;
    input.oninput = () => {
      loadout[c.key] = Number(input.value);
      r.querySelector("[data-v]")!.textContent = input.value;
      updateStartup();
      on.onLoadout(loadout);
    };
    lo.append(r);
  }
  for (const key of ["loopGuard", "contextMonitor", "safetyGuard"] as const) {
    const hint = t(`hook.${key}.hint`);
    const r = h(`<label class="check" title="${esc(hint)}"><input type="checkbox" ${loadout.hooks[key] ? "checked" : ""}/> <span>${t(`hook.${key}.label`)}<small>${esc(hint)}</small></span></label>`);
    const input = r.querySelector("input")!;
    input.onchange = () => {
      loadout.hooks[key] = input.checked;
      on.onLoadout(loadout);
    };
    lo.append(r);
  }
  root.append(lo);

  // Harness settings
  const hs = h(`<section class="card"><div class="section-title">${t("harness.title")}</div></section>`);
  const check = (key: "autoCompact" | "promptCaching" | "toolSearch" | "autoRetryLoop") => {
    const r = h(`<label class="check"><input type="checkbox" ${settings[key] ? "checked" : ""}/> <span>${t(`set.${key}`)}<small>${t(`set.${key}.hint`)}</small></span></label>`);
    const input = r.querySelector("input")!;
    input.onchange = () => {
      settings[key] = input.checked;
      updateStartup();
      on.onSettings(settings);
    };
    hs.append(r);
  };
  const range = (key: "compactThreshold" | "maxParallel" | "maxTurns" | "budgetUsd", min: number, max: number, stepV: number, fmt: (v: number) => string) => {
    const r = h(`
      <div class="ctl">
        <div class="ctl-head"><span>${t(`set.${key}`)}</span><b data-v>${fmt(settings[key])}</b></div>
        <input type="range" min="${min}" max="${max}" step="${stepV}" value="${settings[key]}"/>
        <div class="hint">${t(`set.${key}.hint`)}</div>
      </div>`);
    const input = r.querySelector("input")!;
    input.oninput = () => {
      settings[key] = Number(input.value);
      r.querySelector("[data-v]")!.textContent = fmt(settings[key]);
      on.onSettings(settings);
    };
    hs.append(r);
  };
  const del = h(`
    <div class="ctl">
      <div class="ctl-head"><span>${t("del.label")}</span></div>
      <select>
        <option value="never">${t("del.never")}</option>
        <option value="auto">${t("del.auto")}</option>
        <option value="always">${t("del.always")}</option>
      </select>
      <div class="hint">${t("del.hint")}</div>
    </div>`);
  const sel = del.querySelector("select")!;
  sel.value = settings.delegation;
  sel.onchange = () => {
    settings.delegation = sel.value as HarnessSettings["delegation"];
    on.onSettings(settings);
  };
  hs.append(del);
  range("maxParallel", 1, 8, 1, (v) => `${v}`);
  check("autoCompact");
  range("compactThreshold", 0.5, 0.95, 0.05, pct);
  check("promptCaching");
  check("toolSearch");
  check("autoRetryLoop");
  range("maxTurns", 20, 200, 5, (v) => `${v}`);
  range("budgetUsd", 1, 50, 1, (v) => `$${v}`);
  root.append(hs);

  // Model lab
  const lc = orch.longContext;
  const lab = h(`
    <details class="card lab">
      <summary class="section-title">${t("lab.title")} — ${esc(orch.name)} ${specsTag(orch)}</summary>
      <p class="hint">${esc(orch.source)}</p>
      ${lc ? `<p class="hint">${t("lab.longctx", { n: fmtK(lc.above), in: lc.priceIn, out: lc.priceOut })}</p>` : ""}
      <p class="hint">${t("lab.hint")}</p>
    </details>`);
  const fields: [keyof ModelProfile, number][] = [
    ["contextWindow", 1000], ["maxOutput", 1000], ["priceIn", 0.05], ["priceOut", 0.05], ["speed", 5],
    ["reliability", 0.01], ["loopTendency", 0.01], ["delegationSkill", 0.01], ["qualityHorizon", 1000], ["toolCapacity", 5],
  ];
  const grid = h(`<div class="lab-grid"></div>`);
  for (const [key, stepV] of fields) {
    const r = h(`<label><span>${t(`f.${key}`)}</span><input type="number" step="${stepV}" value="${orch[key]}"/></label>`);
    const input = r.querySelector("input")!;
    input.onchange = () => {
      const v = Number(input.value);
      if (!Number.isFinite(v) || v <= 0) return;
      (orch as unknown as Record<string, number>)[key] = v;
      updateStartup();
      on.onModelEdit(orch);
    };
    grid.append(r);
  }
  lab.append(grid);
  root.append(lab);
}

function renderImportCard(imp: ImportView, on: LeftPanelHandlers): HTMLElement {
  const card = h(`<section class="card import"><div class="section-title">${t("imp.title")}</div></section>`);
  const scan = imp.profile?.harnesses.find((x) => x.harness === imp.harnessId) ?? null;
  if (!imp.profile || !scan) {
    card.append(h(`<p class="hint">${t("imp.hint")}</p>`));
    const zone = h(`
      <label class="drop">
        <input type="file" accept="application/json,.json" hidden />
        <span class="drop-btn">${t("imp.load")}</span>
        <small>${t("imp.drop")}</small>
      </label>`);
    const input = zone.querySelector("input")!;
    input.onchange = () => input.files?.[0] && on.onImportFile(input.files[0]);
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("over"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("over");
      const f = e.dataTransfer?.files?.[0];
      if (f) on.onImportFile(f);
    });
    card.append(zone);
    if (imp.error) card.append(h(`<p class="fail-reason">${esc(t("imp.error", { msg: imp.error }))}</p>`));
    return card;
  }

  card.append(h(`<p class="small">${t("imp.loaded", { harness: esc(scan.label), host: esc(imp.profile.host) })}</p>`));
  const found = imp.profile.harnesses.filter((x) => x.found);
  if (found.length > 1) {
    const r = h(`<label class="ctl"><div class="ctl-head"><span>${t("imp.pick")}</span></div><select></select></label>`);
    const s = r.querySelector("select")!;
    s.innerHTML = found.map((x) => `<option value="${esc(x.harness)}">${esc(x.label)}</option>`).join("");
    s.value = scan.harness;
    s.onchange = () => on.onPickHarness(s.value);
    card.append(r);
  }
  card.append(h(detectedHtml(scan)));
  const clear = h(`<button class="small-btn">${t("imp.clear")}</button>`);
  clear.onclick = on.onClearImport;
  card.append(clear);
  return card;
}

function detectedHtml(s: HarnessScan): string {
  const names = (xs: string[]) => {
    const shown = xs.slice(0, 14).map((x) => `<code>${esc(x)}</code>`).join(" ");
    return xs.length > 14 ? `${shown} <span class="muted">+${xs.length - 14}</span>` : shown || '<span class="muted">—</span>';
  };
  const tok = (xs: { tokens: number }[]) => fmtK(xs.reduce((a, b) => a + b.tokens, 0));
  const hooks = Object.entries(s.hooks).map(([k, v]) => `${k} ×${v}`);
  return `
    <details class="detected" open>
      <summary>${t("imp.detected")}</summary>
      <dl>
        <dt>${t("imp.memory")} <b>${tok(s.memory)}</b></dt><dd>${s.memory.map((m) => `<code>${esc(m.name)}</code> ${fmtK(m.tokens)}`).join("<br>") || "—"}</dd>
        <dt>${t("comp.skills.label")} <b>${s.skills.length} · ${tok(s.skills)}</b></dt><dd>${names(s.skills.map((x) => x.name))}</dd>
        <dt>${t("comp.mcpServers.label")} <b>${s.mcpServers.length}</b></dt><dd>${names(s.mcpServers)}</dd>
        <dt>${t("comp.plugins.label")} <b>${s.plugins.length}</b></dt><dd>${names(s.plugins)}</dd>
        <dt>${t("comp.agents.label")} <b>${s.agents.length} · ${tok(s.agents)}</b></dt><dd>${names(s.agents.map((x) => x.name))}</dd>
        <dt>${t("comp.commands.label")} <b>${s.commands.length} · ${tok(s.commands)}</b></dt><dd>${names(s.commands.map((x) => x.name))}</dd>
        <dt>${t("imp.hooks")} <b>${hooks.length}</b></dt><dd>${names(hooks)}</dd>
      </dl>
    </details>`;
}

function renderStartup(el: HTMLElement, l: Loadout, s: HarnessSettings, orch: ModelProfile, sub: ModelProfile): void {
  const o = startupTokens(l, s, "orchestrator");
  const sb = startupTokens(l, s, "subagent");
  const tools = visibleToolCount(l, s);
  const fill = o.total / orch.contextWindow;
  const items = o.items.filter((i) => i.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  el.innerHTML = `
    <div class="startup-total">${t("startup.total", { tokens: fmtK(o.total), pct: pct(fill), model: orch.short, window: fmtK(orch.contextWindow) })}</div>
    <div class="bar"><div style="width:${Math.min(100, fill * 100)}%;background:${fill > 0.5 ? "#ff6b6b" : fill > 0.2 ? "#fcc419" : "#51cf66"}"></div></div>
    <ul class="breakdown">${items.map((i) => `<li><span>${t(`st.${i.key}`, { n: i.n })}</span><b>${fmtK(i.tokens)}</b></li>`).join("")}</ul>
    <div class="muted small">${t("startup.sub", { tokens: fmtK(sb.total), pct: pct(sb.total / sub.contextWindow), model: sub.short })}
      <b class="${tools > orch.toolCapacity ? "bad" : ""}">${tools}</b> / ${t("startup.capacity", { n: orch.toolCapacity })}</div>`;
}

// ------------------------------------------------------------------ center & right

export function renderStats(el: HTMLElement, sim: Simulation): void {
  const tt = sim.totals();
  const cacheRate = tt.tokensIn > 0 ? tt.cachedIn / tt.tokensIn : 0;
  el.innerHTML = `
    <div class="chip status ${sim.status}">${t(`status.${sim.status}`)}</div>
    <div class="chip"><span>${t("stat.time")}</span><b>${sim.t}s</b></div>
    <div class="chip"><span>${t("stat.cost")}</span><b>${money(tt.cost)}</b><small>/ ${money(sim.cfg.settings.budgetUsd)}</small></div>
    <div class="chip"><span>${t("stat.input")}</span><b>${fmtK(tt.tokensIn)}</b><small>${t("stat.cached", { pct: pct(cacheRate) })}</small></div>
    <div class="chip"><span>${t("stat.output")}</span><b>${fmtK(tt.tokensOut)}</b></div>
    <div class="chip"><span>${t("stat.turns")}</span><b>${tt.turns}</b></div>
    <div class="chip"><span>${t("stat.agents")}</span><b>${tt.agents}</b></div>
    <div class="chip"><span>${t("stat.compactions")}</span><b>${tt.compactions}</b></div>
    <div class="chip"><span>${t("stat.loops")}</span><b class="${tt.loops ? "warn" : ""}">${tt.loops}</b></div>
    <div class="chip grow"><span>${t("stat.progress")}</span><div class="bar"><div style="width:${tt.progress * 100}%"></div></div><b>${pct(tt.progress)}</b></div>`;
}

export function renderInspector(el: HTMLElement, sim: Simulation, a: Agent): void {
  const ctx = sim.ctx(a);
  const win = a.model.contextWindow;
  const basePct = (a.ctxBase / win) * 100;
  const histPct = (a.ctxHistory / win) * 100;
  const maxTurns = Math.round(sim.cfg.settings.maxTurns * (sim.cfg.settings.autoRetryLoop ? 1.5 : 1));
  const rot = sim.rotFactor(a);
  const conf = sim.toolConfusion(a);
  const st = startupTokens(sim.loadout, sim.cfg.settings, a.role);
  const longRate = a.model.longContext && priceFor(a.model, ctx).in !== a.model.priceIn;
  el.innerHTML = `
    <div class="insp-head">
      <div><b>${a.role === "orchestrator" ? t("insp.orchestrator") : esc(a.name)}</b> <span class="muted">· ${esc(a.model.name)}</span>
      ${a.specialist ? `<span class="tag ok">${t("insp.specialist")}</span>` : ""}</div>
      <span class="state-chip" style="background:${STATE_COLORS[a.state]}">${t(`state.${a.state}`)}</span>
    </div>
    <div class="ctx-line"><b>${fmtK(ctx)}</b> / ${fmtK(win)} tokens <span class="muted">· ${t("insp.peak", { tokens: fmtK(a.peakTokens), pct: pct(a.peakFill) })}</span></div>
    <div class="stack-bar">
      <div class="seg base" style="width:${Math.min(100, basePct)}%"></div>
      <div class="seg hist" style="width:${Math.min(100 - Math.min(100, basePct), histPct)}%"></div>
    </div>
    <div class="legend"><span class="dot base"></span>${t("insp.startup")} ${fmtK(a.ctxBase)} <span class="dot hist"></span>${t("insp.history")} ${fmtK(a.ctxHistory)}
      ${longRate ? `<span class="tag est">${t("insp.longctx")}</span>` : ""}</div>
    <div class="metrics">
      <div><span>${t("insp.work")}</span><b>${a.workDone}/${a.workTotal}</b>${a.workAssigned ? `<small>${t("insp.delegated", { n: a.workAssigned })}</small>` : ""}</div>
      <div><span>${t("insp.turns")}</span><b>${a.turns}/${maxTurns}</b></div>
      <div><span>${t("insp.toolSuccess")}</span><b>${pct(sim.successProb(a))}</b></div>
      <div><span>${t("insp.ctxQuality")}</span><b class="${rot < 0.9 ? "bad" : ""}">${pct(rot)}</b><small>${t("insp.horizon", { n: fmtK(a.model.qualityHorizon) })}</small></div>
      <div><span>${t("insp.toolSel")}</span><b class="${conf < 1 ? "bad" : ""}">${pct(conf)}</b></div>
      <div><span>${t("insp.cost")}</span><b>${money(a.cost)}</b></div>
      <div><span>${t("insp.inputTokens")}</span><b>${fmtK(a.tokensIn)}</b><small>${t("stat.cached", { pct: a.tokensIn ? pct(a.cachedIn / a.tokensIn) : "0%" })}</small></div>
      <div><span>${t("insp.compLoops")}</span><b>${a.compactions} · ${a.loops}</b></div>
    </div>
    ${a.failReason ? `<div class="fail-reason">✕ ${esc(failText(a.failReason))}</div>` : ""}
    <details class="startup-detail"><summary>${t("insp.breakdown", { n: fmtK(st.total) })}</summary>
      <ul class="breakdown">${st.items.filter((i) => i.tokens > 0).map((i) => `<li><span>${t(`st.${i.key}`, { n: i.n })}</span><b>${fmtK(i.tokens)}</b></li>`).join("")}</ul>
    </details>
    <p class="muted small">${t(`state.${a.state}.desc`)}</p>`;
}

export function renderLog(el: HTMLElement, events: readonly SimEvent[], filterId: string | null): void {
  const items = (filterId ? events.filter((e) => e.agentId === filterId) : events).slice(-150).reverse();
  el.innerHTML = items
    .map((e) => `<li class="ev ${e.kind}"><time>${e.t}s</time><b>${esc(e.agentName)}</b><span>${esc(eventText(e))}</span></li>`)
    .join("");
}

// ------------------------------------------------------------------ modals

export function outcomeHtml(sim: Simulation): string {
  const g = grade(sim);
  const tt = sim.totals();
  const sc = sim.cfg.scenario;
  const ok = sim.status === "success";
  const star = (on: boolean) => `<span class="${on ? "on" : ""}">★</span>`;
  return `
    <h2 class="${ok ? "good" : "bad"}">${t(ok ? "out.complete" : "out.failed")}</h2>
    ${ok ? "" : `<p class="fail-reason">${esc(failText(sim.failReason))}</p>`}
    <div class="big-stars">${star(g.stars >= 1)}${star(ok && g.underBudget)}${star(ok && g.inTime)}</div>
    <div class="outcome-grid">
      <div><span>${t("out.cost")}</span><b class="${g.underBudget ? "good" : "bad"}">${money(tt.cost)}</b><small>${t("out.goal", { v: money(sc.challenge.maxCost) })}</small></div>
      <div><span>${t("out.time")}</span><b class="${g.inTime ? "good" : "bad"}">${sim.t}s</b><small>${t("out.goal", { v: `${sc.challenge.maxTime}s` })}</small></div>
      <div><span>${t("out.mainPeak")}</span><b>${fmtK(sim.root.peakTokens)}</b><small>${t("out.ofWindow", { pct: pct(sim.root.peakFill) })}</small></div>
      <div><span>${t("out.inputBilled")}</span><b>${fmtK(tt.tokensIn)}</b><small>${t("stat.cached", { pct: pct(tt.tokensIn ? tt.cachedIn / tt.tokensIn : 0) })}</small></div>
      <div><span>${t("out.subagents")}</span><b>${tt.agents - 1}</b></div>
      <div><span>${t("out.loopsComp")}</span><b>${tt.loops} · ${tt.compactions}</b></div>
    </div>
    <div class="lesson"><b>${t("out.lesson")}</b><p>${esc(scText(sc.id, "lesson", sc.lesson))}</p></div>
    <div class="modal-actions">
      <button data-act="retry">${t("out.retry")}</button>
      <button data-act="reseed" class="primary">${t("out.newSeed")}</button>
      <button data-act="bench">${t("out.benchAll")}</button>
      <button data-act="close">${t("out.close")}</button>
    </div>`;
}

export function benchHtml(sc: Scenario, rows: BenchRow[], progress: string): string {
  const sorted = [...rows].sort((a, b) => b.successRate - a.successRate || a.avgCost - b.avgCost);
  const body = sorted
    .map((r) => {
      const fails = Object.entries(r.failures).map(([k, v]) => `${t(`short.${k}`)} ${v}`).join(", ") || "—";
      return `<tr>
        <td>${esc(r.model.name)} ${r.model.specs === "official" ? "" : specsTag(r.model)}</td>
        <td><div class="cell-bar"><div style="width:${r.successRate * 100}%"></div><span>${pct(r.successRate)}</span></div></td>
        <td class="${r.avgCost <= sc.challenge.maxCost ? "good" : "bad"}">${money(r.avgCost)}</td>
        <td>${r.avgTime.toFixed(0)}s</td>
        <td>${fmtK(r.avgPeakTokens)} <small class="muted">${pct(r.avgPeakFill)}</small></td>
        <td>${r.avgLoops.toFixed(1)}</td>
        <td>${r.avgCompactions.toFixed(1)}</td>
        <td class="muted small">${esc(fails)}</td>
      </tr>`;
    })
    .join("");
  const cols = ["model", "success", "cost", "time", "peak", "loops", "comp", "fail"].map((k) => `<th>${t(`bench.${k}`)}</th>`).join("");
  return `
    <h2>${t("bench.title", { s: esc(scText(sc.id, "title", sc.title)) })}</h2>
    <p class="muted small">${t("bench.desc", { n: rows[0]?.runs ?? 0 })} ${esc(progress)} ${t("bench.note")}</p>
    <div class="table-wrap"><table class="bench"><thead><tr>${cols}</tr></thead><tbody>${body}</tbody></table></div>
    <div class="modal-actions"><button data-act="close" class="primary">${t("out.close")}</button></div>`;
}

export function helpHtml(): string {
  const ps = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"].map((k) => `<p>${t(`help.${k}`)}</p>`).join("");
  return `
    <h2>${t("help.title")}</h2>
    <div class="help">${ps}<p class="muted small">${t("help.keys")}</p></div>
    <div class="modal-actions"><button data-act="close" class="primary">${t("help.ok")}</button></div>`;
}
