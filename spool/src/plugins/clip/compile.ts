// Emits a clip's functions: the smooth play/reverse, baked frames, and the tick driver.
import { FOREVER, FunctionId, ScoreTarget, Time } from "@helix-mc/helix";
import { FunctionNode } from "@helix-mc/helix/internal";
import type { Countdown, FunctionContext } from "@helix-mc/helix";
import { activeTracks, resolve, type ClipState } from "./resolve";

/** Generates every function the clip's used drivers need. */
export function compileClip(clip: ClipState): void {
  if (resolve(clip).mode === "smooth") compileSmooth(clip);
  else compileFrames(clip);
}

function compileSmooth(clip: ClipState): void {
  const { duration } = resolve(clip);
  const tracks = activeTracks(clip);
  if (clip.usedPlay || clip.usedTick) {
    clip.dp.functionAt(`${clip.name}/play`).build((asCaller) => {
      tracks.forEach((track) => track.emitSmooth(asCaller, duration, false));
      scheduleEvents(clip, asCaller);
    });
  }
  if (clip.usedReverse) {
    clip.dp.functionAt(`${clip.name}/reverse`).build((asCaller) => {
      tracks.forEach((track) => track.emitSmooth(asCaller, duration, true));
    });
  }
}

function compileFrames(clip: ClipState): void {
  const { duration, period, cycling, stride } = resolve(clip);
  const ns = clip.dp.name;
  const frames = new Map<string, Keyframe>();

  const schedule = (asCaller: FunctionContext, keys: Keyframe[]) => {
    for (const key of keys) {
      const path = framePath(clip, key);
      frames.set(path, key);
      if (key.tick === 0) asCaller.emit(new FunctionNode(path));
      else
        asCaller
          .schedule()
          .functionAppend(FunctionId(`${ns}:${path}`), Time(key.tick));
    }
  };
  if (clip.usedPlay) {
    clip.dp
      .functionAt(`${clip.name}/play`)
      .build((asCaller) => schedule(asCaller, keyframes(clip, false)));
  }
  if (clip.usedReverse) {
    clip.dp
      .functionAt(`${clip.name}/reverse`)
      .build((asCaller) => schedule(asCaller, keyframes(clip, true)));
  }
  if (clip.usedTick) {
    // The looping counter wraps at the period, so its step must divide it.
    let step = stride;
    while (period % step !== 0) step--;
    const keys: Keyframe[] = [];
    for (let tick = 0; tick < period; tick += step)
      keys.push({ tick, pose: (tick + step - 1) % period, interp: step });
    keys.forEach((key) => frames.set(framePath(clip, key), key));
    emitTickDriver(clip, keys, cycling ? FOREVER : duration);
  }

  // Only the frames a driver reaches: every track's contribution, plus events on that tick.
  const tracks = activeTracks(clip);
  for (const [path, key] of frames) {
    clip.dp.functionAt(path).build((asCaller) => {
      tracks.forEach((track) =>
        track.emitFrame(asCaller, key.pose, period, duration, key.interp),
      );
      clip.events.get(key.pose)?.forEach((event) => event(asCaller));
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
export function framePath(clip: ClipState, key: Keyframe): string {
  const base = `${clip.name}/frame_${key.pose}`;
  return key.interp === resolve(clip).stride ? base : `${base}_${key.interp}t`;
}

/**
 * The frames `play` (or `reverse`) runs, one every `stride` ticks.
 * Each targets the pose due when the next keyframe starts, so the tween lands on time.
 */
export function keyframes(clip: ClipState, reverse: boolean): Keyframe[] {
  const { duration, period, stride } = resolve(clip);
  // Reverse starts on the rest frame and steps backwards, landing on frame_0.
  const rest = (duration - 1) % period;
  const poseAt = (tick: number) =>
    reverse ? (((rest - tick) % period) + period) % period : tick % period;
  const keys: Keyframe[] = [];
  for (let tick = 0; tick < duration; tick += stride) {
    const end = Math.min(tick + stride, duration);
    keys.push({ tick, pose: poseAt(end - 1), interp: end - tick });
  }
  return keys;
}

/** The continuous tick driver (loop/start/stop), timed via `dp.timing`. */
function emitTickDriver(
  clip: ClipState,
  keys: Keyframe[],
  runTicks: number,
): void {
  const period = resolve(clip).period;
  const name = clip.name; // resolved function paths
  // The score holder is the label, so the counter reads `cog`, not `zzzprivate/cog`.
  const holder = clip.label;
  const frame = clip.dp.objective("anim").score(ScoreTarget(holder));
  const life: Countdown = { objective: clip.dp.objective("anim_life"), holder };
  const timing = clip.dp.timing;

  clip.dp.functionAt(`${name}/start`).build((asCaller) => {
    frame.set(0);
    timing.start(asCaller, life, runTicks);
  });
  clip.dp.functionAt(`${name}/stop`).build((asCaller) => {
    timing.stop(asCaller, life);
  });
  clip.dp.functionAt(`${name}/step`).build((asServer) => {
    for (const key of keys) {
      asServer.if(frame.equal(key.tick), (asServerOnFrame) =>
        asServerOnFrame.emit(new FunctionNode(framePath(clip, key))),
      );
    }
    frame.add(1);
    asServer.if(frame.equal(period), () => frame.set(0));
    timing.advance(asServer, life);
  });
  clip.dp.functionAt(`${name}/tick`, "tick").build((asServer) => {
    asServer.if(timing.active(life), (asServerPlaying) =>
      asServerPlaying.emit(new FunctionNode(`${name}/step`)),
    );
  });
}

/** Schedule timeline events for the smooth (frameless) path. */
function scheduleEvents(clip: ClipState, asCaller: FunctionContext): void {
  for (const [tick, events] of clip.events) {
    if (tick === 0) {
      events.forEach((event) => event(asCaller));
    } else {
      const id = `${clip.name}/event_${tick}`;
      clip.dp
        .functionAt(id)
        .build((asScheduled) => events.forEach((event) => event(asScheduled)));
      asCaller
        .schedule()
        .function_(FunctionId(`${clip.dp.name}:${id}`), Time(tick));
    }
  }
}
