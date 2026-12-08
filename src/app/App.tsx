import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { benchmarkFleetModel, benchmarkModel, seedsFrom, type BenchRow, type FleetBenchRow } from "../domain/benchmark";
import { defaultLoadout, defaultSettings, type HarnessSettings, type Loadout } from "../domain/catalog";
import { Simulation, type SimEvent } from "../domain/engine";
import {
  applyFleetSetup,
  defaultFleetSettings,
  findFleetScenario,
  FleetSimulation,
  isFleetScenario,
  type FleetSettings,
} from "../domain/fleet";
import type { FsmSubject } from "../ui/fsmView";
import { loadoutFromScan, parseProfile } from "../domain/harness";
import { cloneModels, findModel, type ModelProfile } from "../domain/models";
import { applySetup, findScenario, SCENARIOS } from "../domain/scenarios";
import { ContextChart } from "./components/center/ContextChart";
import { EventLog } from "./components/center/EventLog";
import { Stage } from "./components/center/Stage";
import { StatsBar } from "./components/center/StatsBar";
import { FleetChartPanel, FleetStage, FleetStatsBar } from "./components/fleet/FleetCenter";
import { FleetCard, FleetMissionCard, FleetStartupCard } from "./components/fleet/FleetLeft";
import { FleetBenchView, FleetOutcomeView } from "./components/fleet/FleetModals";
import { TaskInspector } from "./components/fleet/TaskInspector";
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
import { isFinished, useRunner } from "./useSimulation";

const HELP_SEEN_KEY = "agent-fsm-help-seen";
const MAX_PROFILE_BYTES = 5_000_000;
const BENCH_SEEDS = 20;
const FLEET_BENCH_SEEDS = 5;

type Run = Simulation | FleetSimulation;

type ModalState =
  | { kind: "help" }
  | { kind: "outcome"; sim: Run }
  | { kind: "bench"; rows: BenchRow[]; progress: string }
  | { kind: "fbench"; rows: FleetBenchRow[]; progress: string }
  | null;

interface Setup {
  loadout: Loadout;
  settings: HarnessSettings;
  fleet: FleetSettings;
}

const NO_IMPORT: ImportState = { profile: null, harnessId: null, error: null };
const IDLE_SUBJECT: FsmSubject = { id: "none", state: "idle", transitions: {}, lastTransition: null };

/** Mission setup (its naive harness), with the imported harness on top when there is one. */
function setupFor(missionId: string, imp: ImportState): Setup {
  const next = isFleetScenario(missionId)
    ? applyFleetSetup(findFleetScenario(missionId), defaultLoadout(), defaultSettings(), defaultFleetSettings())
    : { ...applySetup(findScenario(missionId), defaultLoadout(), defaultSettings()), fleet: defaultFleetSettings() };
  const scan = imp.profile?.harnesses.find((h) => h.harness === imp.harnessId);
  return { ...next, loadout: scan ? loadoutFromScan(scan, next.loadout) : next.loadout };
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
const firstSelection = (run: Run) => (run instanceof FleetSimulation ? "task-1" : "main");

export function App() {
  const { t } = useI18n();
  const [models, setModels] = useState<ModelProfile[]>(cloneModels);
  const [missionId, setMissionId] = useState(SCENARIOS[2].id);
  const [orchId, setOrchId] = useState("claude-opus-5-5");
  const [subId, setSubId] = useState("claude-sonnet-5-5");
  const [imp, setImp] = useState<ImportState>(NO_IMPORT);
  const [{ loadout, settings, fleet }, setSetup] = useState<Setup>(() => setupFor(SCENARIOS[2].id, NO_IMPORT));
  const [seed, setSeed] = useState(1);
  const [speed, setSpeed] = useState(10);
  const [runKey, setRunKey] = useState(0);
  const [selectedId, setSelectedId] = useState("main");
  const [onlySelected, setOnlySelected] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const benchToken = useRef(0);

  const isFleet = isFleetScenario(missionId);
  const orch = findModel(models, orchId);
  const sub = subId === "same" ? orch : findModel(models, subId);

  const sim = useMemo<Run>(() => {
    if (isFleetScenario(missionId)) {
      return new FleetSimulation({
        scenario: findFleetScenario(missionId), dispatcherModel: orch, workerModel: sub, loadout, settings, fleet, seed,
      });
    }
    return new Simulation({
      scenario: findScenario(missionId), orchestratorModel: orch, subagentModel: sub,
      loadout: structuredClone(loadout), settings: { ...settings }, seed,
    });
    // runKey forces a fresh run with the same config.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionId, orch, sub, loadout, settings, fleet, seed, runKey]);

  const onFinish = useCallback((s: Run) => {
    setTimeout(() => setModal((m) => m ?? { kind: "outcome", sim: s }), 500);
  }, []);
  const { playing, setPlaying, step } = useRunner<Run>(sim, speed, onFinish);

  useEffect(() => {
    if (!helpSeenBefore()) setModal({ kind: "help" });
  }, []);
  useEffect(() => setSelectedId(firstSelection(sim)), [sim]);

  const reset = useCallback(() => setRunKey((k) => k + 1), []);
  const reseed = useCallback(() => setSeed(randomSeed()), []);
  const togglePlay = useCallback(() => {
    if (isFinished(sim)) return reset();
    setPlaying((p) => !p);
  }, [sim, reset, setPlaying]);

  const applyMission = (id: string, nextImp: ImportState = imp) => {
    setMissionId(id);
    setSetup(setupFor(id, nextImp));
  };
  const changeImport = (nextImp: ImportState) => {
    setImp(nextImp);
    setSetup(setupFor(missionId, nextImp));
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

  /** Runs one model per macrotask so the table fills in progressively and the page stays responsive. */
  const runBenchmark = () => {
    setPlaying(false);
    const token = ++benchToken.current;
    const fixedSub = subId === "same" ? null : sub;
    const subLabel = isFleet ? "" : fixedSub ? t("bench.subFixed", { m: fixedSub.short }) : t("bench.subSame");
    const label = (key: string, params = {}) => `${t(key, params)} ${subLabel}`;
    const run = <R,>(one: (m: ModelProfile) => R, show: (rows: R[], progress: string) => void) => {
      const rows: R[] = [];
      show(rows, label("bench.running", { i: 0, n: models.length }));
      const next = (i: number) => {
        if (benchToken.current !== token) return;
        if (i >= models.length) return show([...rows], label("bench.done"));
        rows.push(one(models[i]));
        show([...rows], label("bench.running", { i: i + 1, n: models.length }));
        setTimeout(() => next(i + 1), 0);
      };
      setTimeout(() => next(0), 30);
    };
    if (isFleet) {
      const input = { scenario: findFleetScenario(missionId), loadout, settings, fleet, seeds: seedsFrom(seed, FLEET_BENCH_SEEDS) };
      run((m) => benchmarkFleetModel(input, m), (rows, progress) => setModal({ kind: "fbench", rows, progress }));
    } else {
      const input = { scenario: findScenario(missionId), loadout, settings, subagentModel: fixedSub, seeds: seedsFrom(seed, BENCH_SEEDS) };
      run((m) => benchmarkModel(input, m), (rows, progress) => setModal({ kind: "bench", rows, progress }));
    }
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
  const setLoadout = (l: Loadout) => setSetup((s) => ({ ...s, loadout: l }));
  const setSettings = (st: HarnessSettings) => setSetup((s) => ({ ...s, settings: st }));
  const setFleet = (f: FleetSettings) => setSetup((s) => ({ ...s, fleet: f }));

  return (
    <>
      <TopBar
        models={models}
        scenarioId={missionId}
        orchId={orchId}
        subId={subId}
        speed={speed}
        playing={playing}
        fleet={isFleet}
        llmDispatcher={fleet.dispatcher === "llm"}
        onScenario={(id) => applyMission(id)}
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
          {sim instanceof FleetSimulation ? (
            <FleetMissionCard scenario={sim.cfg.scenario} onReapply={() => applyMission(missionId)} />
          ) : (
            <MissionCard scenario={sim.cfg.scenario} onReapply={() => applyMission(missionId)} />
          )}
          <ImportCard
            imp={imp}
            onFile={(f) => void importFile(f)}
            onPick={(id) => changeImport({ ...imp, harnessId: id })}
            onClear={() => changeImport(NO_IMPORT)}
          />
          {sim instanceof FleetSimulation ? (
            <>
              <FleetStartupCard scenario={sim.cfg.scenario} loadout={loadout} settings={settings} fleet={fleet} />
              <FleetCard scenario={sim.cfg.scenario} fleet={fleet} onChange={setFleet} />
            </>
          ) : (
            <StartupCard loadout={loadout} settings={settings} orch={orch} sub={sub} />
          )}
          <LoadoutCard scenario={sim instanceof FleetSimulation ? findScenario(SCENARIOS[0].id) : sim.cfg.scenario} loadout={loadout} onChange={setLoadout} />
          <HarnessCard settings={settings} fleet={isFleet} onChange={setSettings} />
          <ModelLab key={(isFleet ? sub : orch).id} model={isFleet ? sub : orch} onEdit={editModel} />
        </aside>

        {sim instanceof FleetSimulation ? (
          <FleetBody sim={sim} selectedId={selectedId} onSelect={setSelectedId} onlySelected={onlySelected} onToggle={setOnlySelected} />
        ) : (
          <SoloBody sim={sim} selectedId={selectedId} onSelect={setSelectedId} onlySelected={onlySelected} onToggle={setOnlySelected} />
        )}
      </main>

      {modal && (
        <Modal onClose={closeModal}>
          {modal.kind === "help" && <HelpView onClose={closeModal} />}
          {modal.kind === "outcome" &&
            (modal.sim instanceof FleetSimulation ? (
              <FleetOutcomeView sim={modal.sim} onAction={onOutcome} />
            ) : (
              <OutcomeView sim={modal.sim} onAction={onOutcome} />
            ))}
          {modal.kind === "bench" && <BenchView scenario={findScenario(missionId)} rows={modal.rows} progress={modal.progress} onClose={closeModal} />}
          {modal.kind === "fbench" && <FleetBenchView scenario={findFleetScenario(missionId)} rows={modal.rows} progress={modal.progress} onClose={closeModal} />}
        </Modal>
      )}
    </>
  );
}

interface BodyProps<R> {
  sim: R;
  selectedId: string;
  onSelect: (id: string) => void;
  onlySelected: boolean;
  onToggle: (v: boolean) => void;
}

function SoloBody({ sim, selectedId, onSelect, onlySelected, onToggle }: BodyProps<Simulation>) {
  const { t } = useI18n();
  const agent = sim.agent(selectedId) ?? sim.root;
  return (
    <>
      <section className="center">
        <StatsBar sim={sim} />
        <Stage sim={sim} selectedId={agent.id} onSelect={onSelect} />
        <div className="bottom">
          <ContextChart sim={sim} selectedId={agent.id} />
          <EventLog events={sim.events} belongs={(e) => e.agentId === agent.id} onlySelected={onlySelected} onToggle={onToggle} />
        </div>
      </section>
      <aside className="right panel">
        <FsmPanel agent={agent} label={agent.role === "orchestrator" ? t("insp.orchestrator") : agent.name} runId={sim} />
        <Inspector sim={sim} agent={agent} />
      </aside>
    </>
  );
}

function FleetBody({ sim, selectedId, onSelect, onlySelected, onToggle }: BodyProps<FleetSimulation>) {
  const { t } = useI18n();
  const isDispatcher = selectedId === "dispatcher" && sim.dispatcher !== null;
  const taskId = Number(selectedId.replace("task-", ""));
  const task = isDispatcher ? null : sim.task(taskId) ?? sim.tasks[0] ?? null;
  const lastAgentId = task?.agentIds[task.agentIds.length - 1];
  const agent = isDispatcher ? sim.dispatcher : lastAgentId ? sim.agent(lastAgentId) ?? null : null;
  const belongs = (e: SimEvent) => (isDispatcher ? e.agentId === "dispatcher" : task !== null && e.agentName === `#${task.id}`);
  return (
    <>
      <section className="center">
        <FleetStatsBar sim={sim} />
        <FleetStage sim={sim} selectedId={isDispatcher ? "dispatcher" : `task-${task?.id ?? 0}`} onSelect={onSelect} />
        <div className="bottom">
          <FleetChartPanel sim={sim} />
          <EventLog events={sim.events} belongs={belongs} onlySelected={onlySelected} onToggle={onToggle} />
        </div>
      </section>
      <aside className="right panel">
        <FsmPanel
          agent={agent ?? IDLE_SUBJECT}
          label={isDispatcher ? t("ti.dispatcher") : task ? `${t("ti.title", { id: task.id })}${agent ? ` · ${agent.id}` : ""}` : ""}
          runId={sim}
        />
        <TaskInspector sim={sim} task={task} agent={agent} />
      </aside>
    </>
  );
}
