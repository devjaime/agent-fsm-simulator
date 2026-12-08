import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HarnessSettings, Loadout } from "../domain/catalog";
import { Simulation } from "../domain/engine";
import type { ModelProfile } from "../domain/models";
import type { Scenario } from "../domain/scenarios";
import { useAnimationFrame } from "./useAnimationFrame";

export interface SimConfig {
  scenario: Scenario;
  orch: ModelProfile;
  sub: ModelProfile;
  loadout: Loadout;
  settings: HarnessSettings;
  seed: number;
}

const DOM_REFRESH_MS = 120;
const MAX_STEPS_PER_FRAME = 500;

export const isFinished = (sim: Simulation) => sim.status === "success" || sim.status === "failed";

/**
 * Owns the mutable Simulation and its clock. A new run starts whenever the config or
 * `runKey` changes. Canvases draw every frame on their own; this hook only re-renders
 * React (the DOM panels) a few times per second while something changed.
 */
export function useSimulation(cfg: SimConfig, runKey: number, speed: number, onFinish: (sim: Simulation) => void) {
  const sim = useMemo(
    () =>
      new Simulation({
        scenario: cfg.scenario,
        orchestratorModel: cfg.orch,
        subagentModel: cfg.sub,
        loadout: structuredClone(cfg.loadout),
        settings: { ...cfg.settings },
        seed: cfg.seed,
      }),
    [cfg, runKey],
  );

  const [playing, setPlaying] = useState(false);
  const [version, setVersion] = useState(0);
  const acc = useRef(0);
  const lastDom = useRef(0);
  const finishedFor = useRef<Simulation | null>(null);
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

  return { sim, playing, setPlaying, step, version };
}
