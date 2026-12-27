import { useCallback, useEffect, useMemo, useState } from "react";
import { promptScenarios, workloadFor } from "../../domain/citripio/compare";
import { clearHistory, historyEnabled, loadHistory, saveHistory, setHistoryEnabled, type HistoryEntry } from "../../domain/citripio/history";
import { providerInfo } from "../../domain/citripio/providers/registry";
import { CitripioSession, type SendOptions } from "../../domain/citripio/session";
import { findScenario, type Scenario } from "../../domain/scenarios";
import { extend } from "../../ui/i18n";
import { Brand, type View } from "../components/TopBar";
import { useI18n } from "../i18n";
import { AnalysisPanel } from "./AnalysisPanel";
import { ComparePanel, type SimulatorSetup } from "./ComparePanel";
import { ConnectDialog, type Connection, type Connections } from "./ConnectDialog";
import { ExportDialog } from "./ExportDialog";
import { FlowPanel } from "./FlowPanel";
import { HistoryDialog } from "./HistoryDialog";
import { InputPanel } from "./InputPanel";
import "./lab.css";
import { PromptPanel } from "./PromptPanel";
import { QualityPanel } from "./QualityPanel";
import { SendDialog } from "./SendDialog";
import { LAB_STRINGS } from "./strings";
import { LabContext, useLab, type Lab, type LabTab } from "./useLab";

extend(LAB_STRINGS);

const TABS: readonly LabTab[] = ["analysis", "flow", "quality", "compare"];
type DialogId = "connect" | "history" | "export" | "send-analyze" | "send-compile" | null;

interface Props extends SimulatorSetup {
  onView: (v: View) => void;
  onSimulate: (scenarios: readonly Scenario[]) => void;
}

export default function LabView({ onView, onSimulate, ...setup }: Props) {
  const { t } = useI18n();
  const [session] = useState(() => new CitripioSession());
  const [tab, setTab] = useState<LabTab>("analysis");
  const [dialog, setDialog] = useState<DialogId>(null);
  const [notice, setNotice] = useState("");
  const [sendOptions, setSendOptions] = useState<SendOptions>({ redact: true, anonymize: false });
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  const [penalty, setPenalty] = useState(0);
  const scenario = scenarioId ? findScenario(scenarioId) : null;

  const lab: Lab = useMemo(() => {
    const external = () => providerInfo(session.getState().providerId).adapter !== null;
    return {
      session, sendOptions, setSendOptions, notify: setNotice, openTab: setTab,
      openConnect: () => setDialog("connect"),
      openExport: () => setDialog("export"),
      analyze: () => {
        setTab("analysis");
        if (external()) setDialog("send-analyze");
        else void session.analyze();
      },
      regenerate: () => (external() ? setDialog("send-compile") : void session.regenerate()),
      sendToSimulator: () => {
        const { spec, initial } = session.getState();
        const prompt = session.prompt();
        if (!spec || !initial || !prompt) return;
        const pair = session.simulate(() => promptScenarios({ initial, spec, prompt, scenario: scenario ?? workloadFor(spec.taskType), ambiguityPenalty: penalty }));
        if (pair) onSimulate(pair.map((s, i) => ({ ...s, title: t(i ? "lab.cmp.b" : "lab.cmp.a") })));
      },
    };
  }, [session, sendOptions, scenario, penalty, onSimulate, t]);

  // The status line clears itself so an old message does not look current.
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(id);
  }, [notice]);

  return (
    <LabContext.Provider value={lab}>
      <LabShell
        onView={onView} setup={setup} tab={tab} dialog={dialog} setDialog={setDialog} notice={notice}
        scenario={scenario} penalty={penalty} onScenario={setScenarioId} onPenalty={setPenalty}
      />
    </LabContext.Provider>
  );
}

interface ShellProps {
  onView: (v: View) => void;
  setup: SimulatorSetup;
  tab: LabTab;
  dialog: DialogId;
  setDialog: (d: DialogId) => void;
  notice: string;
  scenario: Scenario | null;
  penalty: number;
  onScenario: (id: string) => void;
  onPenalty: (n: number) => void;
}

function LabShell({ onView, setup, tab, dialog, setDialog, notice, scenario, penalty, onScenario, onPenalty }: ShellProps) {
  const { t, toggle } = useI18n();
  const { session, state, openTab, sendOptions } = useLab();
  const { spec, compiled, machine } = state;
  const [connections, setConnections] = useState<Connections>({});
  const [history, setHistory] = useState<{ on: boolean; entries: readonly HistoryEntry[] }>(() => ({ on: historyEnabled(localStorage), entries: loadHistory(localStorage) }));
  const close = useCallback(() => setDialog(null), [setDialog]);
  const onConnection = useCallback((id: string, c: Connection | undefined) => setConnections((all) => ({ ...all, [id]: c })), []);

  useEffect(() => {
    if (!history.on || !spec || !compiled) return;
    setHistory({ on: true, entries: saveHistory(localStorage, { id: spec.id, savedAt: new Date().toISOString(), spec, prompt: compiled }) });
    // Saved on each compilation, not on every change of the specification.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled, history.on]);

  const send = (kind: "analyze" | "compile") => {
    close();
    void (kind === "analyze" ? session.analyze(sendOptions) : session.regenerate(sendOptions));
  };
  const prompt = dialog === "export" ? session.prompt() : null;

  return (
    <>
      <header className="topbar lab-top">
        <Brand view="lab" onView={onView} />
        <div className="controls">
          <span className={`lab-state s-${machine.state}`} role="status" id="lab-state">{t(`lab.state.${machine.state}`)}</span>
          <button onClick={() => setDialog("connect")}>{t("lab.connect")}</button>
          <button onClick={() => setDialog("history")}>{t("lab.history")}</button>
          <button onClick={() => session.reset()}>{t("lab.new")}</button>
          <button className="lang" title={t("lang.title")} onClick={toggle}>{t("lang.switch")}</button>
        </div>
      </header>
      <div className="lab-hero">
        <Logo />
        <div>
          <p className="lab-name"><b>Citripio Lab</b> — {t("lab.subtitle")} <small>{t("nav.experimental")}</small></p>
          <p className="muted">{t("lab.tagline")} <span className="lab-pitch">{t("lab.pitch")}</span></p>
        </div>
        <p className="lab-notice" role="status" aria-live="polite">{notice}</p>
      </div>
      <ErrorBar />
      <main className="lab-layout">
        <InputPanel />
        <section className="lab-center">
          <div className="tabs" role="tablist" aria-label={t("lab.an.title")}>
            {TABS.map((x) => (
              <button
                key={x} role="tab" id={`lab-tab-${x}`} aria-selected={x === tab} aria-controls="lab-tabpanel" tabIndex={x === tab ? 0 : -1} onClick={() => openTab(x)}
                onKeyDown={(e) => {
                  const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!step) return;
                  const next = TABS[(TABS.indexOf(x) + step + TABS.length) % TABS.length];
                  openTab(next);
                  document.getElementById(`lab-tab-${next}`)?.focus();
                }}
              >
                {t(`lab.tab.${x}`)}
              </button>
            ))}
          </div>
          <div key={tab} className="lab-tabpanel" role="tabpanel" id="lab-tabpanel" aria-labelledby={`lab-tab-${tab}`}>
            {tab === "analysis" && <AnalysisPanel />}
            {tab === "flow" && <FlowPanel />}
            {tab === "quality" && <QualityPanel />}
            {tab === "compare" && <ComparePanel setup={setup} scenario={scenario ?? workloadFor(spec?.taskType ?? "general")} penalty={penalty} onScenario={onScenario} onPenalty={onPenalty} />}
          </div>
        </section>
        <PromptPanel />
      </main>

      {dialog === "connect" && <ConnectDialog connections={connections} onConnection={onConnection} onClose={close} />}
      {dialog === "send-analyze" && <SendDialog kind="analyze" onSend={() => send("analyze")} onClose={close} />}
      {dialog === "send-compile" && <SendDialog kind="compile" onSend={() => send("compile")} onClose={close} />}
      {dialog === "export" && spec && prompt && <ExportDialog spec={spec} prompt={prompt} onClose={close} />}
      {dialog === "history" && (
        <HistoryDialog
          enabled={history.on} entries={history.entries} onClose={close}
          onToggle={(on) => { setHistoryEnabled(localStorage, on); setHistory({ on: historyEnabled(localStorage), entries: loadHistory(localStorage) }); }}
          onOpen={(e) => { session.loadSpecification(e.spec, e.prompt); openTab("analysis"); close(); }}
          onClear={() => { clearHistory(localStorage); setHistory({ on: true, entries: [] }); }}
        />
      )}
    </>
  );
}

function ErrorBar() {
  const { t } = useI18n();
  const { session, state, analyze } = useLab();
  const { error, machine, providerId } = state;
  if (!error) return null;
  const failed = machine.state === "ERROR";
  return (
    <div className="lab-error" role="alert">
      <p>
        <b>{t(`lab.err.${error.code}`)}</b> {error.code !== "limit" && error.detail}{" "}
        {!failed && state.compiled?.engine === "citripio" && !["limit", "file"].includes(error.code) && t("lab.err.fallback")}
      </p>
      {failed && <button className="small-btn" onClick={analyze}>{t("lab.err.retry")}</button>}
      {failed && providerId !== "offline" && <button className="small-btn" onClick={() => { session.setProvider("offline"); void session.analyze(); }}>{t("lab.err.offline")}</button>}
      <button className="ghost" aria-label={t("lab.close")} onClick={() => session.dismissError()}>✕</button>
    </div>
  );
}

/** A citrus slice inside a speech bubble. */
function Logo() {
  return (
    <svg className="lab-logo" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 4a26 26 0 1 1-13.4 48.3L7 58l3.7-13.2A26 26 0 0 1 32 4Z" fill="#c0eb3f" />
      <circle cx="32" cy="30" r="20" fill="#1c2408" />
      {[0, 60, 120, 180, 240, 300].map((a) => <path key={a} d="M32 27 L25.5 14.5 A17 17 0 0 1 38.5 14.5 Z" fill="#c0eb3f" transform={`rotate(${a} 32 30)`} />)}
    </svg>
  );
}
