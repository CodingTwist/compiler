import { ArgInput, LoweredValue } from "./value";

/**
 * A score holder: a selector or a fake-player name like `#math`.
 *
 *   ScoreTarget("#total")        -> "#total"
 *   ScoreTarget(Selector.self()) -> "@s"
 */
export class ScoreTargetValue extends LoweredValue {
  constructor(readonly target: string | ArgInput) {
    super();
  }
}

export type ScoreTarget = ScoreTargetValue;

/** A score holder: a selector, or a fake-player name like `"#total"`. */
export const ScoreTarget = (target: string | ArgInput): ScoreTargetValue =>
  new ScoreTargetValue(target);
