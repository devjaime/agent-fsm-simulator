import { mapStrings, redactSecrets } from "./privacy";
import { parseIntentSpecification } from "./schema";
import type { CompiledPrompt, IntentSpecification } from "./types";

/** Local history is off until the user turns it on. Turning it off, or "delete all", removes every byte. */
const KEY = "agent-fsm-citripio-history";
const MAX_ENTRIES = 20;

export interface HistoryEntry {
  id: string;
  savedAt: string;
  spec: IntentSpecification;
  prompt: CompiledPrompt | null;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The key existing at all means the user opted in. */
export function historyEnabled(store: Store): boolean {
  try {
    return store.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

export function setHistoryEnabled(store: Store, on: boolean): void {
  try {
    if (!on) store.removeItem(KEY);
    else if (store.getItem(KEY) === null) store.setItem(KEY, "[]");
  } catch {
    // Storage is blocked or full: the page keeps working without history.
  }
}

export function loadHistory(store: Store): HistoryEntry[] {
  try {
    const raw = JSON.parse(store.getItem(KEY) ?? "[]") as HistoryEntry[];
    return raw.flatMap((e) => {
      try {
        return [{ ...e, spec: parseIntentSpecification(e.spec) }];
      } catch {
        return []; // Written by another version, or altered.
      }
    });
  } catch {
    return [];
  }
}

/** Saves or replaces an entry. Credentials are removed before writing. */
export function saveHistory(store: Store, entry: HistoryEntry): HistoryEntry[] {
  if (!historyEnabled(store)) return [];
  const next = [mapStrings(entry, redactSecrets), ...loadHistory(store).filter((e) => e.id !== entry.id)].slice(0, MAX_ENTRIES);
  try {
    store.setItem(KEY, JSON.stringify(next));
    return next;
  } catch {
    return loadHistory(store);
  }
}

export function clearHistory(store: Store): void {
  if (historyEnabled(store)) store.setItem(KEY, "[]");
}
