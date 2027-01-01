import { useEffect, useRef, useState } from "react";
import { joinHeard } from "../domain/citripio/simple";

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const speech = (): (new () => Recognition) | undefined => {
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export type DictationError = "blocked" | "failed";

/** Turns speech into text with the browser. It only starts when the person asks. */
export function useDictation(onText: (text: string) => void, onError: (e: DictationError) => void) {
  const current = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  useEffect(() => () => current.current?.abort(), []);

  const start = (lang: string, before: string) => {
    const Speech = speech();
    if (!Speech || current.current) return;
    const r = new Speech();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => onText(joinHeard(before, Array.from(e.results, (x) => x[0].transcript)));
    r.onerror = (e) => {
      if (e.error !== "aborted") onError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "blocked" : "failed");
    };
    r.onend = () => {
      current.current = null;
      setListening(false);
    };
    current.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      r.onend();
      onError("failed");
    }
  };
  /** Ends and keeps the last words. */
  const stop = () => current.current?.stop();
  /** Ends now: no more text arrives. */
  const cancel = () => {
    const r = current.current;
    if (!r) return;
    r.onresult = null;
    r.abort();
  };
  return { supported: speech() !== undefined, listening, start, stop, cancel };
}
