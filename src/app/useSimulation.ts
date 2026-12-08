import { useCallback, useEffect, useRef, useState } from "react";
import type { RunStatus } from "../domain/engine";
import { useAnimationFrame } from "./useAnimationFrame";

/** Anything the clock can drive: the single-agent Simulation or the FleetSimulation. */
export interface Runner {
  status: RunStatus;
  step(): void;
}

const DOM_REFRESH_MS = 120;
const MAX_STEPS_PER_FRAME = 500;

export const isFinished = (sim: Runner) => sim.status === "success" || sim.status === "failed";

/**
 * Drives a run's clock. The caller builds the run (a new object = a new run). Canvases draw
 * every frame on their own; this hook only re-renders React (the DOM panels) a few times per
 * second while something changed.
 */
export function useRunner<T extends Runner>(sim: T, speed: number, onFinish: (sim: T) => void) {
  const [playing, setPlaying] = useState(false);
  const [version, setVersion] = useState(0);
  const acc = useRef(0);
  const lastDom = useRef(0);
  const finishedFor = useRef<T | null>(null);
  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    onFinishRef.current = onFinish;
  });

  useEffect(() => {
    setPlaying(false);
    acc.current = 0;
    finishedFor.current = null;
    setVersion((v) => v + 1);
  }, [sim]);

  const checkFinished = useCallback(() => {
    if (!isFinished(sim) || finishedFor.current === sim) return;
    finishedFor.current = sim;
    setPlaying(false);
    setVersion((v) => v + 1);
    onFinishRef.current(sim);
  }, [sim]);

  useAnimationFrame((now, dt) => {
    if (!playing || isFinished(sim)) return;
    acc.current += dt * speed;
    const n = Math.min(MAX_STEPS_PER_FRAME, Math.floor(acc.current));
    acc.current -= n;
    for (let i = 0; i < n && !isFinished(sim); i++) sim.step();
    checkFinished();
    if (n > 0 && now - lastDom.current >= DOM_REFRESH_MS) {
      lastDom.current = now;
      setVersion((v) => v + 1);
    }
  });

  const step = useCallback(() => {
    if (isFinished(sim)) return;
    setPlaying(false);
    sim.step();
    setVersion((v) => v + 1);
    checkFinished();
  }, [sim, checkFinished]);

  return { playing, setPlaying, step, version };
}
