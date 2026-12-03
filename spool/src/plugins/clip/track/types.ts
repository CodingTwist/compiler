// The interface every clip track implements.
import type { FunctionContext } from "@helix-mc/helix";

export type TrackMode = "smooth" | "frame";

/** A compiled track the clip can drive. */
export interface Track {
  readonly mode: TrackMode;
  /** A track with nothing to animate (an untouched primary model track); skipped. */
  empty(): boolean;
  /** Highest absolute keyframe tick this track defines (0 if it spans the clip duration). */
  length(): number;
  /** Distinct frame count for frame mode (the clip cycles `frame_(t % period)`). */
  period(duration: number): number;
  /** If this track is a pure periodic spin, its revolution frame count (for snap). */
  revolution(): number | undefined;
  /** Most ticks one baked keyframe may span; native interpolation fills the gap. */
  stride(): number;
  /** Frame mode: emit the commands for frame index `f`, reached over `interp` ticks. */
  emitFrame(
    asCaller: FunctionContext,
    frame: number,
    period: number,
    duration: number,
    interp: number,
  ): void;
  /** Smooth mode: emit the one-shot native tween toward the end pose (or base if `reverse`). */
  emitSmooth(asCaller: FunctionContext, duration: number, reverse: boolean): void;
}
