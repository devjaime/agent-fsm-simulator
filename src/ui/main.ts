import "../style.css";
import { benchmarkModel, seedsFrom, type BenchRow } from "../domain/benchmark";
import { defaultLoadout, defaultSettings, type HarnessSettings, type Loadout } from "../domain/catalog";
import { Simulation } from "../domain/engine";
import { loadoutFromScan, parseProfile, type HarnessProfile } from "../domain/harness";
import { cloneModels, findModel, type ModelFamily, type ModelProfile } from "../domain/models";
import { applySetup, findScenario, SCENARIOS } from "../domain/scenarios";
import { drawChart } from "./chartView";
import { FsmView } from "./fsmView";
import { applyStatic, getLang, scText, setLang, t } from "./i18n";
import { benchHtml, esc, helpHtml, outcomeHtml, renderInspector, renderLeftPanel, renderLog, renderStats } from "./panels";
import { TreeView } from "./treeView";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const SPEEDS = [2, 5, 10, 25, 60, 150];

interface AppState {
  models: ModelProfile[];
  scenarioId: string;
  orchId: string;
  subId: string; // "same" or a model id
  loadout: Loadout;
  settings: HarnessSettings;
  seed: number;
  speed: number;
  playing: boolean;
  selectedId: string;
  profile: HarnessProfile | null;
  harnessId: string | null;
  importError: string | null;
}

const firstScenario = SCENARIOS[2];
const initial = applySetup(firstScenario, defaultLoadout(), defaultSettings());
const state: AppState = {
  models: cloneModels(),
  scenarioId: firstScenario.id,
  orchId: "claude-opus-5-5",
  subId: "claude-sonnet-5-5",
  loadout: initial.loadout,
  settings: initial.settings,
  seed: 1,
  speed: 10,
  playing: false,
  selectedId: "main",
  profile: null,
  harnessId: null,
  importError: null,
};

const tree = new TreeView($("tree"));
const fsm = new FsmView($("fsm"));
let sim = buildSim();
let outcomeShown = false;

function orchModel(): ModelProfile {
  return findModel(state.models, state.orchId);
}
function subModel(): ModelProfile {
  return state.subId === "same" ? orchModel() : findModel(state.models, state.subId);
}

function buildSim(): Simulation {
  return new Simulation({
    scenario: findScenario(state.scenarioId),
    orchestratorModel: orchModel(),
    subagentModel: subModel(),
    loadout: structuredClone(state.loadout),
    settings: { ...state.settings },
    seed: state.seed,
  });
}

function reset(): void {
  sim = buildSim();
  tree.reset();
  fsm.reset();
  outcomeShown = false;
  state.selectedId = "main";
  setPlaying(false);
  lastLogKey = "";
  refreshDom(true);
}

function setPlaying(p: boolean): void {
  state.playing = p;
  $("play").textContent = t(p ? "ctl.pause" : "ctl.play");
}

function renderLeft(): void {
  renderLeftPanel($("left"), findScenario(state.scenarioId), state.loadout, state.settings, orchModel(), subModel(), { profile: state.profile, harnessId: state.harnessId, error: state.importError }, {
    onLoadout: () => reset(),
    onSettings: () => reset(),
    onModelEdit: () => reset(),
    onReapplySetup: () => applyScenario(state.scenarioId),
    onImportFile: (f) => void importFile(f),
    onPickHarness: (id) => {
      state.harnessId = id;
      applyScenario(state.scenarioId);
    },
    onClearImport: () => {
      state.profile = null;
      state.harnessId = null;
      applyScenario(state.scenarioId);
    },
  });
}

function applyScenario(id: string): void {
  state.scenarioId = id;
  const next = applySetup(findScenario(id), defaultLoadout(), defaultSettings());
  const scan = state.profile?.harnesses.find((h) => h.harness === state.harnessId);
  state.loadout = scan ? loadoutFromScan(scan, next.loadout) : next.loadout;
  state.settings = next.settings;
  renderLeft();
  reset();
}

async function importFile(f: File): Promise<void> {
  try {
    if (f.size > 5_000_000) throw new Error("file is larger than 5 MB");
    const profile = parseProfile(JSON.parse(await f.text()));
    const first = profile.harnesses.find((h) => h.found) ?? profile.harnesses[0];
    if (!first) throw new Error("no harness in the profile");
    state.profile = profile;
    state.harnessId = first.harness;
    state.importError = null;
  } catch (err) {
    state.importError = err instanceof Error ? err.message : String(err);
  }
  applyScenario(state.scenarioId);
}

// ------------------------------------------------------------------ controls

const opt = (value: string, label: string) => `<option value="${esc(value)}">${esc(label)}</option>`;
const FAMILIES: ModelFamily[] = ["claude", "openai", "google", "chinese", "hypothetical"];

function modelOptionsHtml(): string {
  return FAMILIES.map((f) => {
    const ms = state.models.filter((m) => m.family === f);
    return ms.length ? `<optgroup label="${esc(t(`group.${f}`))}">${ms.map((m) => opt(m.id, m.name)).join("")}</optgroup>` : "";
  }).join("");
}

/** (Re)build every piece of static text: run once at start and on each language switch. */
function renderChrome(): void {
  document.documentElement.lang = getLang();
  applyStatic();
  const sc = $<HTMLSelectElement>("scenario");
  sc.innerHTML = SCENARIOS.map((s, i) => opt(s.id, `${i + 1}. ${scText(s.id, "title", s.title)}`)).join("");
  sc.value = state.scenarioId;
  const om = $<HTMLSelectElement>("orch-model");
  om.innerHTML = modelOptionsHtml();
  om.value = state.orchId;
  const sm = $<HTMLSelectElement>("sub-model");
  sm.innerHTML = opt("same", t("ctl.same")) + modelOptionsHtml();
  sm.value = state.subId;
  const sp = $<HTMLSelectElement>("speed");
  sp.innerHTML = SPEEDS.map((s) => opt(String(s), t("ctl.speedUnit", { n: s }))).join("");
  sp.value = String(state.speed);
  setPlaying(state.playing);
}

$("lang").onclick = () => {
  setLang(getLang() === "en" ? "es" : "en");
  renderChrome();
  renderLeft();
  lastLogKey = "";
  refreshDom(true);
  if (!$("modal").classList.contains("hidden")) closeModal();
};

$<HTMLSelectElement>("scenario").onchange = (e) => applyScenario((e.target as HTMLSelectElement).value);
$<HTMLSelectElement>("orch-model").onchange = (e) => {
  state.orchId = (e.target as HTMLSelectElement).value;
  renderLeft();
  reset();
};
$<HTMLSelectElement>("sub-model").onchange = (e) => {
  state.subId = (e.target as HTMLSelectElement).value;
  renderLeft();
  reset();
};
$<HTMLSelectElement>("speed").onchange = (e) => (state.speed = Number((e.target as HTMLSelectElement).value));
$("play").onclick = () => togglePlay();
$("step").onclick = () => stepOnce();
$("reset").onclick = () => reset();
$("reseed").onclick = () => {
  state.seed = Math.floor(Math.random() * 1_000_000) + 1;
  reset();
};
$("bench").onclick = () => runBenchmark();
$("help").onclick = () => openModal(helpHtml());
$<HTMLInputElement>("log-filter").onchange = () => {
  lastLogKey = "";
  refreshDom(true);
};

$("tree").addEventListener("click", (e) => {
  const id = tree.hitTest(e.clientX, e.clientY);
  if (id) {
    state.selectedId = id;
    lastLogKey = "";
    refreshDom(true);
  }
});

document.addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement).matches("input, select, textarea")) return;
  if (e.code === "Space") {
    e.preventDefault();
    togglePlay();
  } else if (e.key === "s" || e.key === "S") stepOnce();
  else if (e.key === "r" || e.key === "R") reset();
  else if (e.key === "Escape") closeModal();
});

function finished(): boolean {
  return sim.status === "success" || sim.status === "failed";
}

function togglePlay(): void {
  if (finished()) reset();
  setPlaying(!state.playing);
}

function stepOnce(): void {
  if (finished()) return;
  setPlaying(false);
  sim.step();
  afterSteps();
}

function afterSteps(): void {
  if (finished()) {
    setPlaying(false);
    if (!outcomeShown) {
      outcomeShown = true;
      refreshDom(true);
      setTimeout(() => openModal(outcomeHtml(sim)), 500);
    }
  }
}

// ------------------------------------------------------------------ modal

function openModal(html: string): void {
  const card = $("modal-card");
  card.innerHTML = html;
  $("modal").classList.remove("hidden");
  card.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((b) => {
    b.onclick = () => {
      const act = b.dataset.act;
      closeModal();
      if (act === "retry") reset();
      if (act === "reseed") {
        state.seed = Math.floor(Math.random() * 1_000_000) + 1;
        reset();
      }
      if (act === "bench") runBenchmark();
    };
  });
}

function closeModal(): void {
  $("modal").classList.add("hidden");
}

$("modal").addEventListener("click", (e) => {
  if (e.target === $("modal")) closeModal();
});

function runBenchmark(): void {
  setPlaying(false);
  const sc = findScenario(state.scenarioId);
  const seeds = seedsFrom(state.seed, 20);
  const rows: BenchRow[] = [];
  const sub = state.subId === "same" ? null : subModel();
  const subLabel = sub ? t("bench.subFixed", { m: sub.short }) : t("bench.subSame");
  openModal(benchHtml(sc, rows, `${t("bench.running", { i: 0, n: state.models.length })} ${subLabel}`));
  let i = 0;
  const next = () => {
    if ($("modal").classList.contains("hidden")) return;
    if (i >= state.models.length) {
      openModal(benchHtml(sc, rows, `${t("bench.done")} ${subLabel}`));
      return;
    }
    rows.push(benchmarkModel({ scenario: sc, loadout: state.loadout, settings: state.settings, subagentModel: sub, seeds }, state.models[i]));
    i++;
    openModal(benchHtml(sc, rows, `${t("bench.running", { i, n: state.models.length })} ${subLabel}`));
    setTimeout(next, 0);
  };
  setTimeout(next, 30);
}

// ------------------------------------------------------------------ render loop

let lastDom = 0;
let lastLogKey = "";

function refreshDom(force = false): void {
  const now = performance.now();
  if (!force && now - lastDom < 120) return;
  lastDom = now;
  renderStats($("stats"), sim);
  const a = sim.agent(state.selectedId) ?? sim.root;
  renderInspector($("inspector"), sim, a);
  $("fsm-agent").textContent = `· ${a.role === "orchestrator" ? t("insp.orchestrator") : a.name}`;
  const filter = $<HTMLInputElement>("log-filter").checked ? a.id : null;
  const last = sim.events[sim.events.length - 1];
  const key = `${sim.events.length}|${last?.t}|${last?.code}|${filter}`;
  if (key !== lastLogKey) {
    lastLogKey = key;
    renderLog($("log"), sim.events, filter);
  }
}

let acc = 0;
let lastFrame = performance.now();
function frame(now: number): void {
  // Clamp to 1s so low frame rates keep the chosen speed, while a backgrounded tab does not jump ahead.
  const dt = Math.min(1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (state.playing && !finished()) {
    acc += dt * state.speed;
    const n = Math.min(500, Math.floor(acc));
    acc -= n;
    for (let i = 0; i < n && !finished(); i++) sim.step();
    afterSteps();
  }
  const a = sim.agent(state.selectedId) ?? sim.root;
  tree.draw(sim, a.id, now);
  fsm.draw(a, now);
  drawChart($("chart"), sim, a.id);
  refreshDom();
  requestAnimationFrame(frame);
}

renderChrome();
renderLeft();
reset();
requestAnimationFrame(frame);
try {
  if (!localStorage.getItem("agent-fsm-help-seen")) {
    localStorage.setItem("agent-fsm-help-seen", "1");
    openModal(helpHtml());
  }
} catch {
  openModal(helpHtml());
}
