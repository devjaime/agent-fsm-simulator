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

/** Chrome on Android repeats text in long sessions, so there it listens one phrase at a time. */
const onePhrase = () => /Android/.test(navigator.userAgent);

/** Turns speech into text with the browser. It only starts when the person asks. */
export function useDictation(onText: (text: string) => void, onError: (e: DictationError) => void) {
  const current = useRef<Recognition | null>(null);
  const stopping = useRef(false);
  const [listening, setListening] = useState(false);
  const end = (how: "stop" | "abort") => {
    stopping.current = true;
    current.current?.[how]();
  };
  useEffect(() => () => end("abort"), []);

  const start = (lang: string, before: string) => {
    const Speech = speech();
    if (!Speech || current.current) return;
    const r = new Speech();
    const first = before;
    r.lang = lang;
    const phrases = onePhrase();
    let text = before;
    let heard = false;
    let again = phrases;
    r.continuous = !phrases;
    r.interimResults = true;
    r.onresult = (e) => {
      heard = true;
      text = joinHeard(before, Array.from(e.results, (x) => x[0].transcript), phrases);
      onText(text);
    };
    r.onerror = (e) => {
      again = false;
      // Silence after some words is the normal end, not a failure.
      if (e.error === "no-speech" && text !== first) return;
      if (e.error !== "aborted") onError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "blocked" : "failed");
    };
    r.onend = () => {
      // After a pause, keep listening until the person taps or stays silent.
      if (again && heard && !stopping.current) {
        before = text;
        heard = false;
        try {
          return r.start();
        } catch {
          // Fall through: the person can tap again.
        }
      }
      current.current = null;
      setListening(false);
    };
    current.current = r;
    stopping.current = false;
    setListening(true);
    try {
      r.start();
    } catch {
      r.onend();
      onError("failed");
    }
  };
  /** Ends and keeps the last words. */
  const stop = () => end("stop");
  /** Ends now: no more text arrives. */
  const cancel = () => {
    const r = current.current;
    if (!r) return;
    r.onresult = null;
    end("abort");
  };
  return { supported: speech() !== undefined, listening, start, stop, cancel };
}
