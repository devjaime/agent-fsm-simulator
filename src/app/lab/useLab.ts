import { createContext, useContext, useSyncExternalStore } from "react";
import type { CitripioSession, SendOptions, SessionState } from "../../domain/citripio/session";

export type LabTab = "analysis" | "flow" | "quality" | "compare";

export interface LabActions {
  /** Short message for the status line, announced to screen readers. */
  notify: (text: string) => void;
  openTab: (tab: LabTab) => void;
  openConnect: () => void;
  openExport: () => void;
  sendOptions: SendOptions;
  setSendOptions: (o: SendOptions) => void;
  /** Asks for consent first when the provider is a service. */
  analyze: () => void;
  regenerate: () => void;
  /** Adds both prompts to the simulator as scenarios and opens it. */
  sendToSimulator: () => void;
}

export interface Lab extends LabActions {
  session: CitripioSession;
}

export const LabContext = createContext<Lab | null>(null);

export function useLab(): Lab & { state: SessionState } {
  const lab = useContext(LabContext);
  if (!lab) throw new Error("useLab must be used inside <LabView>");
  return { ...lab, state: useSyncExternalStore(lab.session.subscribe, lab.session.getState) };
}
