import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { benchmarkModel, seedsFrom, type BenchRow } from "../domain/benchmark";
import { defaultLoadout, defaultSettings, type HarnessSettings, type Loadout } from "../domain/catalog";
import type { Simulation } from "../domain/engine";
import { loadoutFromScan, parseProfile } from "../domain/harness";
import { cloneModels, findModel, type ModelProfile } from "../domain/models";
import { applySetup, findScenario, SCENARIOS } from "../domain/scenarios";
import { ContextChart } from "./components/center/ContextChart";
import { EventLog } from "./components/center/EventLog";
import { Stage } from "./components/center/Stage";
import { StatsBar } from "./components/center/StatsBar";
import { HarnessCard } from "./components/left/HarnessCard";
import { ImportCard, type ImportState } from "./components/left/ImportCard";
import { LoadoutCard } from "./components/left/LoadoutCard";
import { MissionCard } from "./components/left/MissionCard";
import { ModelLab } from "./components/left/ModelLab";
import { StartupCard } from "./components/left/StartupCard";
import { BenchView, HelpView, Modal, OutcomeView, type OutcomeAction } from "./components/modals/Modals";
import { FsmPanel } from "./components/right/FsmPanel";
import { Inspector } from "./components/right/Inspector";
import { TopBar } from "./components/TopBar";
import { useI18n } from "./i18n";
import { isFinished, useSimulation, type SimConfig } from "./useSimulation";

const HELP_SEEN_KEY = "agent-fsm-help-seen";
const MAX_PROFILE_BYTES = 5_000_000;
const BENCH_SEEDS = 20;

type ModalState =
  | { kind: "help" }
  | { kind: "outcome"; sim: Simulation }
  | { kind: "bench"; rows: BenchRow[]; progress: string }
  | null;

const NO_IMPORT: ImportState = { profile: null, harnessId: null, error: null };

/** Scenario setup (naive harness), with the imported harness on top when there is one. */
function setupFor(scenarioId: string, imp: ImportState): { loadout: Loadout; settings: HarnessSettings } {
  const next = applySetup(findScenario(scenarioId), defaultLoadout(), defaultSettings());
  const scan = imp.profile?.harnesses.find((h) => h.harness === imp.harnessId);
  return { loadout: scan ? loadoutFromScan(scan, next.loadout) : next.loadout, settings: next.settings };
}

function helpSeenBefore(): boolean {
  try {
    if (localStorage.getItem(HELP_SEEN_KEY)) return true;
    localStorage.setItem(HELP_SEEN_KEY, "1");
  } catch {
    /* storage unavailable: show help */
  }
  return false;
}

const randomSeed = () => Math.floor(Math.random() * 1_000_000) + 1;

export function App() {
  const { t } = useI18n();
  const [models, setModels] = useState<ModelProfile[]>(cloneModels);
  const [scenarioId, setScenarioId] = useState(SCENARIOS[2].id);
  const [orchId, setOrchId] = useState("claude-opus-5-5");
  const [subId, setSubId] = useState("claude-sonnet-5-5");
  const [imp, setImp] = useState<ImportState>(NO_IMPORT);
  const [{ loadout, settings }, setSetup] = useState(() => setupFor(SCENARIOS[2].id, NO_IMPORT));
  const [seed, setSeed] = useState(1);
  const [speed, setSpeed] = useState(10);
  const [runKey, setRunKey] = useState(0);
  const [selectedId, setSelectedId] = useState("main");
  const [onlySelected, setOnlySelected] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const benchToken = useRef(0);

  const scenario = findScenario(scenarioId);
  const orch = findModel(models, orchId);
  const sub = subId === "same" ? orch : findModel(models, subId);
  const cfg = useMemo<SimConfig>(() => ({ scenario, orch, sub, loadout, settings, seed }), [scenario, orch, sub, loadout, settings, seed]);

  const onFinish = useCallback((s: Simulation) => {
    setTimeout(() => setModal((m) => m ?? { kind: "outcome", sim: s }), 500);
  }, []);
  const { sim, playing, setPlaying, step } = useSimulation(cfg, runKey, speed, onFinish);

  // First visit: open the help once (an effect, so StrictMode's double render cannot mark it seen early).
  useEffect(() => {
    if (!helpSeenBefore()) setModal({ kind: "help" });
  }, []);
  useEffect(() => setSelectedId("main"), [sim]);
  const agent = sim.agent(selectedId) ?? sim.root;

  const reset = useCallback(() => setRunKey((k) => k + 1), []);
  const reseed = useCallback(() => setSeed(randomSeed()), []);
  const togglePlay = useCallback(() => {
    if (isFinished(sim)) {
      reset();
      return;
    }
    setPlaying((p) => !p);
  }, [sim, reset, setPlaying]);

  const applyScenario = (id: string, nextImp: ImportState = imp) => {
    setScenarioId(id);
    setSetup(setupFor(id, nextImp));
  };
  const changeImport = (nextImp: ImportState) => {
    setImp(nextImp);
    setSetup(setupFor(scenarioId, nextImp));
  };

  const importFile = async (f: File) => {
    try {
      if (f.size > MAX_PROFILE_BYTES) throw new Error("file is larger than 5 MB");
      const profile = parseProfile(JSON.parse(await f.text()));
      const first = profile.harnesses.find((h) => h.found) ?? profile.harnesses[0];
      if (!first) throw new Error("no harness in the profile");
      changeImport({ profile, harnessId: first.harness, error: null });
    } catch (err) {
      setImp((s) => ({ ...s, error: err instanceof Error ? err.message : String(err) }));
    }
  };

  const runBenchmark = () => {
    setPlaying(false);
    const token = ++benchToken.current;
    const seeds = seedsFrom(seed, BENCH_SEEDS);
    const fixedSub = subId === "same" ? null : sub;
    const subLabel = fixedSub ? t("bench.subFixed", { m: fixedSub.short }) : t("bench.subSame");
    const rows: BenchRow[] = [];
    const show = (progress: string) => setModal({ kind: "bench", rows: [...rows], progress: `${progress} ${subLabel}` });
    show(t("bench.running", { i: 0, n: models.length }));
    // One model per macrotask so the table fills in progressively and the page stays responsive.
    const next = (i: number) => {
      if (benchToken.current !== token) return;
      if (i >= models.length) return show(t("bench.done"));
      rows.push(benchmarkModel({ scenario, loadout, settings, subagentModel: fixedSub, seeds }, models[i]));
      show(t("bench.running", { i: i + 1, n: models.length }));
      setTimeout(() => next(i + 1), 0);
    };
    setTimeout(() => next(0), 30);
  };

  const closeModal = useCallback(() => {
    benchToken.current++;
    setModal(null);
  }, []);

  const onOutcome = (a: OutcomeAction) => {
    closeModal();
    if (a === "retry") reset();
    if (a === "reseed") reseed();
    if (a === "bench") runBenchmark();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input, select, textarea")) return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "s" || e.key === "S") step();
      else if (e.key === "r" || e.key === "R") reset();
      else if (e.key === "Escape") closeModal();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [togglePlay, step, reset, closeModal]);

  const editModel = (m: ModelProfile) => setModels((ms) => ms.map((x) => (x.id === m.id ? m : x)));

  return (
    <>
      <TopBar
        models={models}
        scenarioId={scenarioId}
        orchId={orchId}
        subId={subId}
        speed={speed}
        playing={playing}
        onScenario={(id) => applyScenario(id)}
        onOrch={setOrchId}
        onSub={setSubId}
        onSpeed={setSpeed}
        onPlay={togglePlay}
        onStep={step}
        onReset={reset}
        onReseed={reseed}
        onBench={runBenchmark}
        onHelp={() => setModal({ kind: "help" })}
      />
      <main className="layout">
        <aside className="left panel" id="left">
          <MissionCard scenario={scenario} onReapply={() => applyScenario(scenarioId)} />
          <ImportCard
            imp={imp}
            onFile={(f) => void importFile(f)}
            onPick={(id) => changeImport({ ...imp, harnessId: id })}
            onClear={() => changeImport(NO_IMPORT)}
          />
          <StartupCard loadout={loadout} settings={settings} orch={orch} sub={sub} />
          <LoadoutCard scenario={scenario} loadout={loadout} onChange={(l) => setSetup((s) => ({ ...s, loadout: l }))} />
          <HarnessCard settings={settings} onChange={(st) => setSetup((s) => ({ ...s, settings: st }))} />
          <ModelLab key={orch.id} model={orch} onEdit={editModel} />
        </aside>

        <section className="center">
          <StatsBar sim={sim} />
          <Stage sim={sim} selectedId={agent.id} onSelect={setSelectedId} />
          <div className="bottom">
            <ContextChart sim={sim} selectedId={agent.id} />
            <EventLog events={sim.events} agentId={agent.id} onlySelected={onlySelected} onToggle={setOnlySelected} />
          </div>
        </section>

        <aside className="right panel">
          <FsmPanel agent={agent} runId={sim} />
          <Inspector sim={sim} agent={agent} />
        </aside>
      </main>

      {modal && (
        <Modal onClose={closeModal}>
          {modal.kind === "help" && <HelpView onClose={closeModal} />}
          {modal.kind === "outcome" && <OutcomeView sim={modal.sim} onAction={onOutcome} />}
          {modal.kind === "bench" && <BenchView scenario={scenario} rows={modal.rows} progress={modal.progress} onClose={closeModal} />}
        </Modal>
      )}
    </>
  );
}
