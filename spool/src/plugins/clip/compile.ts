// Emits a clip's functions: the smooth play/reverse, baked frames, and the tick driver.
import { FOREVER, FunctionId, ScoreTarget, Time } from "@helix-mc/helix";
import { FunctionNode } from "@helix-mc/helix/internal";
import type { Countdown, FunctionContext } from "@helix-mc/helix";
import { activeTracks, resolve, type ClipState } from "./resolve";

/** Generates every function the clip's used drivers need. */
export function compileClip(s: ClipState): void {
  if (resolve(s).mode === "smooth") compileSmooth(s);
  else compileFrames(s);
}

function compileSmooth(s: ClipState): void {
  const { duration } = resolve(s);
  const tracks = activeTracks(s);
  if (s.usedPlay || s.usedTick) {
    s.dp.functionAt(`${s.name}/play`).build((ctx) => {
      tracks.forEach((t) => t.emitSmooth(ctx, duration, false));
      scheduleEvents(s, ctx);
    });
  }
  if (s.usedReverse) {
    s.dp.functionAt(`${s.name}/reverse`).build((ctx) => {
      tracks.forEach((t) => t.emitSmooth(ctx, duration, true));
    });
  }
}

function compileFrames(s: ClipState): void {
  const { duration, period: P, cycling, stride: S } = resolve(s);
  const ns = s.dp.name;
  const frames = new Map<string, Keyframe>();

  const schedule = (ctx: FunctionContext, keys: Keyframe[]) => {
    for (const k of keys) {
      const path = framePath(s, k);
      frames.set(path, k);
      if (k.tick === 0) ctx.emit(new FunctionNode(path));
      else
        ctx
          .schedule()
          .functionAppend(FunctionId(`${ns}:${path}`), Time(k.tick));
    }
  };
  if (s.usedPlay) {
    s.dp
      .functionAt(`${s.name}/play`)
      .build((ctx) => schedule(ctx, keyframes(s, false)));
  }
  if (s.usedReverse) {
    s.dp
      .functionAt(`${s.name}/reverse`)
      .build((ctx) => schedule(ctx, keyframes(s, true)));
  }
  if (s.usedTick) {
    // The looping counter wraps at P, so its stride must divide P.
    let T = S;
    while (P % T !== 0) T--;
    const keys: Keyframe[] = [];
    for (let k = 0; k < P; k += T)
      keys.push({ tick: k, pose: (k + T - 1) % P, interp: T });
    keys.forEach((k) => frames.set(framePath(s, k), k));
    emitTickDriver(s, keys, cycling ? FOREVER : duration);
  }

  // Only the frames a driver reaches: every track's contribution, plus events on that tick.
  const tracks = activeTracks(s);
  for (const [path, k] of frames) {
    s.dp.functionAt(path).build((ctx) => {
      tracks.forEach((t) => t.emitFrame(ctx, k.pose, P, duration, k.interp));
      s.events.get(k.pose)?.forEach((cb) => cb(ctx));
    });
  }
}

/** One baked frame to run at `tick`, which tweens to `pose` over `interp` ticks. */
export interface Keyframe {
  tick: number;
  pose: number;
  interp: number;
}

/** A frame's function path; a tween shorter than the clip's stride gets its own file. */
export function framePath(s: ClipState, k: Keyframe): string {
  const base = `${s.name}/frame_${k.pose}`;
  return k.interp === resolve(s).stride ? base : `${base}_${k.interp}t`;
}

/**
 * The frames `play` (or `reverse`) runs, one every `stride` ticks.
 * Each targets the pose due when the next keyframe starts, so the tween lands on time.
 */
export function keyframes(s: ClipState, reverse: boolean): Keyframe[] {
  const { duration, period: P, stride: S } = resolve(s);
  // Reverse starts on the rest frame and steps backwards, landing on frame_0.
  const rest = (duration - 1) % P;
  const at = (t: number) => (reverse ? (((rest - t) % P) + P) % P : t % P);
  const keys: Keyframe[] = [];
  for (let t = 0; t < duration; t += S) {
    const end = Math.min(t + S, duration);
    keys.push({ tick: t, pose: at(end - 1), interp: end - t });
  }
  return keys;
}

/** The continuous tick driver (loop/start/stop), timed via `dp.timing`. */
function emitTickDriver(
  s: ClipState,
  keys: Keyframe[],
  runTicks: number,
): void {
  const P = resolve(s).period;
  const name = s.name; // resolved function paths
  // The score holder is the label, so the counter reads `cog`, not `zzzprivate/cog`.
  const holder = s.label;
  const frame = s.dp.objective("anim").score(ScoreTarget(holder));
  const life: Countdown = { objective: s.dp.objective("anim_life"), holder };
  const timing = s.dp.timing;

  s.dp.functionAt(`${name}/start`).build((ctx) => {
    frame.set(0);
    timing.start(ctx, life, runTicks);
  });
  s.dp.functionAt(`${name}/stop`).build((ctx) => {
    timing.stop(ctx, life);
  });
  s.dp.functionAt(`${name}/step`).build((ctx) => {
    for (const k of keys) {
      ctx.if(frame.equal(k.tick), (c) =>
        c.emit(new FunctionNode(framePath(s, k))),
      );
    }
    frame.add(1);
    ctx.if(frame.equal(P), (c) => frame.set(0));
    timing.advance(ctx, life);
  });
  s.dp.functionAt(`${name}/tick`, "tick").build((ctx) => {
    ctx.if(timing.active(life), (c) =>
      c.emit(new FunctionNode(`${name}/step`)),
    );
  });
}

/** Schedule timeline events for the smooth (frameless) path. */
function scheduleEvents(s: ClipState, ctx: FunctionContext): void {
  for (const [tick, cbs] of s.events) {
    if (tick === 0) {
      cbs.forEach((cb) => cb(ctx));
    } else {
      const id = `${s.name}/event_${tick}`;
      s.dp.functionAt(id).build((c) => cbs.forEach((cb) => cb(c)));
      ctx.schedule().function_(FunctionId(`${s.dp.name}:${id}`), Time(tick));
    }
  }
}
