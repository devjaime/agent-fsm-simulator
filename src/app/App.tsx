import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  benchmarkFleetModel,
  benchmarkModel,
  benchmarkOrcaModel,
  benchmarkSwarmModel,
  seedsFrom,
  type BenchRow,
  type FleetBenchRow,
  type ModeBenchRow,
} from "../domain/benchmark";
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
import { applyOrcaSetup, defaultOrcaSettings, findOrcaScenario, isOrcaScenario, OrcaSimulation, type OrcaSettings } from "../domain/orca";
import { applySetup, findScenario, SCENARIOS, type Scenario } from "../domain/scenarios";
import { applySwarmSetup, defaultSwarmSettings, findSwarmScenario, isSwarmScenario, SwarmSimulation, type SwarmSettings } from "../domain/swarm";
import { drawOrcaChart, drawSwarmChart } from "../ui/modeCharts";
import { OrcaGraphView } from "../ui/orcaGraph";
import { scText } from "../ui/i18n";
import { SwarmGraphView } from "../ui/swarmGraph";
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
import { CanvasStage, ChartPanel, ModeBenchView } from "./components/modes/ModeParts";
import { OrcaCard, OrcaInspector, OrcaMissionCard, OrcaOutcomeView, OrcaStatsBar } from "./components/modes/OrcaPanels";
import { SwarmCard, SwarmInspector, SwarmMissionCard, SwarmOutcomeView, SwarmStatsBar } from "./components/modes/SwarmPanels";
import { FsmPanel } from "./components/right/FsmPanel";
import { Inspector } from "./components/right/Inspector";
import { TopBar, type View } from "./components/TopBar";
import { useI18n } from "./i18n";
import { isFinished, useRunner } from "./useSimulation";

const LabView = lazy(() => import("./lab/LabView"));
const LAB_HASH = "#citripio";
const viewFromHash = (): View => (location.hash === LAB_HASH ? "lab" : "sim");

const HELP_SEEN_KEY = "agent-fsm-help-seen";
const MAX_PROFILE_BYTES = 5_000_000;
const BENCH_SEEDS = 20;
const FLEET_BENCH_SEEDS = 5;
const MODE_BENCH_SEEDS = 5;

type Run = Simulation | FleetSimulation | SwarmSimulation | OrcaSimulation;
export type Mode = "solo" | "fleet" | "swarm" | "orca";

function modeOf(id: string): Mode {
  if (isFleetScenario(id)) return "fleet";
  if (isSwarmScenario(id)) return "swarm";
  if (isOrcaScenario(id)) return "orca";
  return "solo";
}

type ModalState =
  | { kind: "help" }
  | { kind: "outcome"; sim: Run }
  | { kind: "bench"; rows: BenchRow[]; progress: string }
  | { kind: "fbench"; rows: FleetBenchRow[]; progress: string }
  | { kind: "mbench"; rows: ModeBenchRow[]; progress: string }
  | null;

interface Setup {
  loadout: Loadout;
  settings: HarnessSettings;
  fleet: FleetSettings;
  swarm: SwarmSettings;
  orca: OrcaSettings;
}

const NO_IMPORT: ImportState = { profile: null, harnessId: null, error: null };
const IDLE_SUBJECT: FsmSubject = { id: "none", state: "idle", transitions: {}, lastTransition: null };

/** Mission setup (its naive harness), with the imported harness on top when there is one. */
function setupFor(missionId: string, imp: ImportState, custom?: Scenario): Setup {
  const rest = { fleet: defaultFleetSettings(), swarm: defaultSwarmSettings(), orca: defaultOrcaSettings() };
  const l = defaultLoadout();
  const st = defaultSettings();
  const mode = modeOf(missionId);
  const next: Setup =
    mode === "fleet" ? { ...rest, ...applyFleetSetup(findFleetScenario(missionId), l, st, rest.fleet) }
    : mode === "swarm" ? { ...rest, ...applySwarmSetup(findSwarmScenario(missionId), l, st, rest.swarm) }
    : mode === "orca" ? { ...rest, ...applyOrcaSetup(findOrcaScenario(missionId), l, st, rest.orca) }
    : { ...rest, ...applySetup(custom ?? findScenario(missionId), l, st) };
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
const firstSelection = (run: Run) =>
  run instanceof FleetSimulation ? "task-1"
  : run instanceof SwarmSimulation ? (run.agents.find((a) => a.role !== "orchestrator")?.id ?? "orchestrator")
  : run instanceof OrcaSimulation ? (run.coordinator ? "coordinator" : "lane-0")
  : "main";

export function App() {
  const { t } = useI18n();
  const [models, setModels] = useState<ModelProfile[]>(cloneModels);
  const [missionId, setMissionId] = useState(SCENARIOS[2].id);
  const [orchId, setOrchId] = useState("claude-opus-5-5");
  const [subId, setSubId] = useState("claude-sonnet-5-5");
  const [imp, setImp] = useState<ImportState>(NO_IMPORT);
  const [{ loadout, settings, fleet, swarm, orca }, setSetup] = useState<Setup>(() => setupFor(SCENARIOS[2].id, NO_IMPORT));
  const [seed, setSeed] = useState(1);
  const [speed, setSpeed] = useState(10);
  const [runKey, setRunKey] = useState(0);
  const [selectedId, setSelectedId] = useState("main");
  const [onlySelected, setOnlySelected] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [view, setView] = useState<View>(viewFromHash);
  // Once opened, the lab stays mounted so switching sections does not lose the work in it.
  const [labOpened, setLabOpened] = useState(view === "lab");
  const [custom, setCustom] = useState<readonly Scenario[]>([]);
  const benchToken = useRef(0);

  const mode = modeOf(missionId);
  const isFleet = mode === "fleet";
  const orch = findModel(models, orchId);
  const sub = subId === "same" ? orch : findModel(models, subId);
  const soloScenario = useCallback((id: string) => custom.find((s) => s.id === id) ?? findScenario(id), [custom]);

  const sim = useMemo<Run>(() => {
    if (isFleetScenario(missionId)) {
      return new FleetSimulation({
        scenario: findFleetScenario(missionId), dispatcherModel: orch, workerModel: sub, loadout, settings, fleet, seed,
      });
    }
    if (isSwarmScenario(missionId)) {
      return new SwarmSimulation({ scenario: findSwarmScenario(missionId), orchestratorModel: orch, agentModel: sub, loadout, settings, swarm, seed });
    }
    if (isOrcaScenario(missionId)) {
      return new OrcaSimulation({ scenario: findOrcaScenario(missionId), coordinatorModel: orch, agentModel: sub, loadout, settings, orca, seed });
    }
    return new Simulation({
      scenario: soloScenario(missionId), orchestratorModel: orch, subagentModel: sub,
      loadout: structuredClone(loadout), settings: { ...settings }, seed,
    });
    // runKey forces a fresh run with the same config.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionId, orch, sub, loadout, settings, fleet, swarm, orca, seed, runKey, soloScenario]);

  const onFinish = useCallback((s: Run) => {
    setTimeout(() => setModal((m) => m ?? { kind: "outcome", sim: s }), 500);
  }, []);
  const { playing, setPlaying, step } = useRunner<Run>(sim, speed, onFinish);

  useEffect(() => {
    if (viewFromHash() === "sim" && !helpSeenBefore()) setModal({ kind: "help" });
  }, []);
  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (view !== "lab") return;
    setLabOpened(true);
    setPlaying(false);
  }, [view, setPlaying]);
  const goTo = useCallback((v: View) => {
    history.pushState(null, "", v === "lab" ? LAB_HASH : `${location.pathname}${location.search}`);
    setView(v);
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
    setSetup(setupFor(id, nextImp, custom.find((s) => s.id === id)));
  };
  const changeImport = (nextImp: ImportState) => {
    setImp(nextImp);
    setSetup(setupFor(missionId, nextImp, custom.find((s) => s.id === missionId)));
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
    const subLabel = mode !== "solo" ? "" : fixedSub ? t("bench.subFixed", { m: fixedSub.short }) : t("bench.subSame");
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
    const showModes = (rows: ModeBenchRow[], progress: string) => setModal({ kind: "mbench", rows, progress });
    if (mode === "swarm") {
      const input = { scenario: findSwarmScenario(missionId), loadout, settings, swarm, seeds: seedsFrom(seed, MODE_BENCH_SEEDS) };
      run((m) => benchmarkSwarmModel(input, m), showModes);
    } else if (mode === "orca") {
      const input = { scenario: findOrcaScenario(missionId), loadout, settings, orca, seeds: seedsFrom(seed, MODE_BENCH_SEEDS) };
      run((m) => benchmarkOrcaModel(input, m), showModes);
    } else if (isFleet) {
      const input = { scenario: findFleetScenario(missionId), loadout, settings, fleet, seeds: seedsFrom(seed, FLEET_BENCH_SEEDS) };
      run((m) => benchmarkFleetModel(input, m), (rows, progress) => setModal({ kind: "fbench", rows, progress }));
    } else {
      const input = { scenario: soloScenario(missionId), loadout, settings, subagentModel: fixedSub, seeds: seedsFrom(seed, BENCH_SEEDS) };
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

  /** Two prompts from Citripio Lab become scenarios. The current harness and models stay as they are. */
  const openPrompts = (scenarios: readonly Scenario[]) => {
    setCustom(scenarios);
    setMissionId(scenarios[0].id);
    goTo("sim");
  };

  useEffect(() => {
    if (view !== "sim") return;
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
  }, [view, togglePlay, step, reset, closeModal]);

  const editModel = (m: ModelProfile) => setModels((ms) => ms.map((x) => (x.id === m.id ? m : x)));
  const setLoadout = (l: Loadout) => setSetup((s) => ({ ...s, loadout: l }));
  const setSettings = (st: HarnessSettings) => setSetup((s) => ({ ...s, settings: st }));
  const setFleet = (f: FleetSettings) => setSetup((s) => ({ ...s, fleet: f }));
  const setSwarm = (w: SwarmSettings) => setSetup((s) => ({ ...s, swarm: w }));
  const setOrca = (o: OrcaSettings) => setSetup((s) => ({ ...s, orca: o }));

  return (
    <>
      {labOpened && (
        <div className="lab-root" hidden={view !== "lab"}>
          <Suspense fallback={<p className="lab-loading">{t("nav.loading")}</p>}>
            <LabView onView={goTo} model={orch} subagentModel={sub} loadout={loadout} settings={settings} seed={seed} onSimulate={openPrompts} />
          </Suspense>
        </div>
      )}
      {view === "sim" && <>
      <TopBar
        onView={goTo}
        custom={custom}
        models={models}
        scenarioId={missionId}
        orchId={orchId}
        subId={subId}
        speed={speed}
        playing={playing}
        mode={mode}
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
          ) : sim instanceof SwarmSimulation ? (
            <SwarmMissionCard scenario={sim.cfg.scenario} onReapply={() => applyMission(missionId)} />
          ) : sim instanceof OrcaSimulation ? (
            <OrcaMissionCard scenario={sim.cfg.scenario} onReapply={() => applyMission(missionId)} />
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
          ) : sim instanceof SwarmSimulation ? (
            <SwarmCard swarm={swarm} onChange={setSwarm} />
          ) : sim instanceof OrcaSimulation ? (
            <OrcaCard scenario={sim.cfg.scenario} orca={orca} onChange={setOrca} />
          ) : (
            <StartupCard loadout={loadout} settings={settings} orch={orch} sub={sub} />
          )}
          <LoadoutCard scenario={sim instanceof Simulation ? sim.cfg.scenario : findScenario(SCENARIOS[0].id)} loadout={loadout} onChange={setLoadout} />
          <HarnessCard settings={settings} fleet={mode !== "solo"} onChange={setSettings} />
          <ModelLab key={(mode === "solo" ? orch : sub).id} model={mode === "solo" ? orch : sub} onEdit={editModel} />
        </aside>

        {sim instanceof FleetSimulation ? (
          <FleetBody sim={sim} selectedId={selectedId} onSelect={setSelectedId} onlySelected={onlySelected} onToggle={setOnlySelected} />
        ) : sim instanceof SwarmSimulation ? (
          <SwarmBody sim={sim} selectedId={selectedId} onSelect={setSelectedId} onlySelected={onlySelected} onToggle={setOnlySelected} />
        ) : sim instanceof OrcaSimulation ? (
          <OrcaBody sim={sim} selectedId={selectedId} onSelect={setSelectedId} onlySelected={onlySelected} onToggle={setOnlySelected} />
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
            ) : modal.sim instanceof SwarmSimulation ? (
              <SwarmOutcomeView sim={modal.sim} onAction={onOutcome} />
            ) : modal.sim instanceof OrcaSimulation ? (
              <OrcaOutcomeView sim={modal.sim} onAction={onOutcome} />
            ) : (
              <OutcomeView sim={modal.sim} onAction={onOutcome} />
            ))}
          {modal.kind === "bench" && <BenchView scenario={findScenario(missionId)} rows={modal.rows} progress={modal.progress} onClose={closeModal} />}
          {modal.kind === "mbench" && (mode === "swarm" || mode === "orca") && (
            <ModeBenchView
              title={scText(missionId, "title", missionId)}
              scoreLabel={t(mode === "swarm" ? "sstat.found" : "ostat.landed")}
              scoreGoal={mode === "swarm" ? findSwarmScenario(missionId).challenge.minFound : findOrcaScenario(missionId).challenge.minLanded}
              maxCost={(mode === "swarm" ? findSwarmScenario(missionId) : findOrcaScenario(missionId)).challenge.maxCost}
              rows={modal.rows}
              progress={modal.progress}
              onClose={closeModal}
            />
          )}
          {modal.kind === "fbench" && <FleetBenchView scenario={findFleetScenario(missionId)} rows={modal.rows} progress={modal.progress} onClose={closeModal} />}
        </Modal>
      )}
      </>}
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

function SwarmBody({ sim, selectedId, onSelect, onlySelected, onToggle }: BodyProps<SwarmSimulation>) {
  const { t } = useI18n();
  const node = selectedId.startsWith("node-") ? sim.node(Number(selectedId.slice(5))) ?? null : null;
  const agent = node ? (node.claim ? sim.agent(node.claim) ?? null : null) : sim.agent(selectedId) ?? null;
  const belongs = (e: SimEvent) => (agent ? e.agentId === agent.id : node !== null && e.params.node === node.label);
  return (
    <>
      <section className="center">
        <SwarmStatsBar sim={sim} />
        <CanvasStage sim={sim} selectedId={selectedId} onSelect={onSelect} make={(c) => new SwarmGraphView(c)} hint={t("sg.hint")} />
        <div className="bottom">
          <ChartPanel sim={sim} title={t("sc.title")} draw={drawSwarmChart} />
          <EventLog events={sim.events} belongs={belongs} onlySelected={onlySelected} onToggle={onToggle} />
        </div>
      </section>
      <aside className="right panel">
        <FsmPanel agent={agent ?? IDLE_SUBJECT} label={agent ? agent.name : node?.label ?? ""} runId={sim} />
        <SwarmInspector sim={sim} agent={agent} node={node} />
      </aside>
    </>
  );
}

function OrcaBody({ sim, selectedId, onSelect, onlySelected, onToggle }: BodyProps<OrcaSimulation>) {
  const { t } = useI18n();
  const isCoord = selectedId === "coordinator" && sim.coordinator !== null;
  const lane = isCoord ? null : sim.lane(Number(selectedId.replace("lane-", ""))) ?? sim.lanes[0] ?? null;
  const lastId = lane?.agentIds[lane.agentIds.length - 1];
  const agent = isCoord ? sim.coordinator : lastId ? sim.agent(lastId) ?? null : null;
  const belongs = (e: SimEvent) => (isCoord ? e.agentId === "coordinator" : lane !== null && e.params.lane === lane.name);
  return (
    <>
      <section className="center">
        <OrcaStatsBar sim={sim} />
        <CanvasStage sim={sim} selectedId={isCoord ? "coordinator" : `lane-${lane?.id ?? 0}`} onSelect={onSelect} make={(c) => new OrcaGraphView(c)} hint={t("og.hint")} />
        <div className="bottom">
          <ChartPanel sim={sim} title={t("oc.title")} draw={drawOrcaChart} />
          <EventLog events={sim.events} belongs={belongs} onlySelected={onlySelected} onToggle={onToggle} />
        </div>
      </section>
      <aside className="right panel">
        <FsmPanel agent={agent ?? IDLE_SUBJECT} label={isCoord ? t("og.coordinator") : lane ? `⎇ ${lane.name}${agent ? ` · ${agent.id}` : ""}` : ""} runId={sim} />
        <OrcaInspector sim={sim} lane={isCoord ? null : lane} agent={agent} />
      </aside>
    </>
  );
}
