/**
 * A named animation timeline of {@link Track}s, compiled to functions.
 *
 * - `play(asCaller)` / `reverse(asCaller)`: one-shot, scheduled (e.g. a door opening).
 * - `loop(asCaller)` + `start(asCaller)`/`stop(asCaller)`: continuous, scoreboard-timed (e.g. a spinning
 * cog).
 *
 * A clip is either smooth (one native interpolation per member) or frame-baked, never both.
 * Compiled in `dp.onFinalize`, so settings chained after the motion still apply.
 */
import { FunctionId, Time } from "@helix-mc/helix";
import { FunctionNode } from "@helix-mc/helix/internal";
import type { FunctionContext } from "@helix-mc/helix";
import { framePath, keyframes } from "./compile";
import { resolve } from "./resolve";
import { ClipTimeline } from "./timeline";

export class Clip extends ClipTimeline {
  // --- drivers -----------------------------------------------------------------
  /** Play the clip forward from a function body (`afterTicks` delays the start). */
  play(asCaller: FunctionContext, afterTicks = 0): void {
    this.state.usedPlay = true;
    this.call(asCaller, "play", afterTicks);
  }
  /** Play the clip backward (door close; spin wind-back). */
  reverse(asCaller: FunctionContext, afterTicks = 0): void {
    this.state.usedReverse = true;
    this.call(asCaller, "reverse", afterTicks);
  }
  /** Start a continuous, tick-driven run (forever unless a duration was set). */
  loop(asCaller: FunctionContext): void {
    this.state.usedTick = true;
    asCaller.emit(new FunctionNode(`${this.state.name}/start`));
  }
  /** Begin (or restart) a timed tick-driven run (`afterTicks` staggers it). */
  start(asCaller: FunctionContext, afterTicks = 0): void {
    this.state.usedTick = true;
    this.call(asCaller, "start", afterTicks);
  }
  /** Halt a tick-driven run. */
  stop(asCaller: FunctionContext): void {
    this.state.usedTick = true;
    asCaller.emit(new FunctionNode(`${this.state.name}/stop`));
  }

  /** Tick count `play` would schedule (for a {@link Cutscene} to offset). */
  playLength(): number {
    return resolve(this.state).duration;
  }

  /** Ensure the functions a {@link Cutscene} schedules get generated. */
  markForCutscene(): void {
    this.state.usedPlay = true;
  }

  /** Emits the whole timeline into `asCaller`, offset by `baseTick`. Used by {@link Cutscene}. */
  scheduleInto(asCaller: FunctionContext, baseTick: number): void {
    const { mode } = resolve(this.state);
    const ns = this.state.dp.name;
    if (mode === "smooth") {
      if (baseTick <= 0) asCaller.emit(new FunctionNode(`${this.state.name}/play`));
      else
        asCaller
          .schedule()
          .function_(FunctionId(`${ns}:${this.state.name}/play`), Time(baseTick));
      return;
    }
    for (const key of keyframes(this.state, false)) {
      const at = baseTick + key.tick;
      const path = framePath(this.state, key);
      if (at <= 0) asCaller.emit(new FunctionNode(path));
      else asCaller.schedule().functionAppend(FunctionId(`${ns}:${path}`), Time(at));
    }
  }

  private call(asCaller: FunctionContext, which: string, afterTicks: number): void {
    const id = `${this.state.name}/${which}`;
    if (afterTicks > 0) {
      asCaller
        .schedule()
        .function_(FunctionId(`${this.state.dp.name}:${id}`), Time(afterTicks));
    } else {
      asCaller.emit(new FunctionNode(id));
    }
  }
}
