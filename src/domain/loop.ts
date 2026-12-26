import type { LoopTransformer, ModelProfile } from "./models";
import type { Rng } from "./rng";

/** What an agent carries so a looped model can think long on one turn and act better on the next. */
export interface Thinker {
  model: ModelProfile;
  /** The last thinking turn was a marathon: the next step gets better odds. */
  deepThink: boolean;
  marathons: number;
}

/** Layers each token goes through, counting every pass over the shared block. */
export function layerPasses(l: LoopTransformer): number {
  return l.prelude + l.block * l.passes + l.coda;
}

/**
 * Output tokens of one thinking turn. A looped model moves part of its reasoning into the
 * extra pass, so it writes less; now and then it falls into marathon thinking and writes
 * many times more. Models without a loop are returned as is, without drawing randomness.
 */
export function think(a: Thinker, tokens: number, rng: Rng): number {
  const l = a.model.loop;
  a.deepThink = false;
  if (!l) return tokens;
  const written = Math.round(tokens * (1 - l.thinkingCut));
  if (!rng.chance(l.marathonChance)) return written;
  a.deepThink = true;
  a.marathons++;
  return Math.round(written * rng.range(l.marathonFactor.min, l.marathonFactor.max));
}

/** Odds of one step: harder steps hurt weaker models more, and a looped model a bit less. */
export function stepOdds(model: ModelProfile, reliability: number, difficulty: number, deepThink = false): number {
  const l = model.loop;
  const odds = Math.pow(reliability, 1 + difficulty * 6 * (1 - (l?.hardStepRelief ?? 0)));
  return l && deepThink ? odds + (1 - odds) * l.marathonGain : odds;
}
