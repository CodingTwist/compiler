// A clip's shared state, and how its duration, mode and frame period are worked out.
import type { Datapack, FunctionContext } from "@helix-mc/helix";
import type { Track } from "./track";

export type Emit = (asCaller: FunctionContext) => void;

/** The resolved timing of a clip. */
export interface Resolved {
  duration: number;
  mode: "smooth" | "frame";
  period: number;
  cycling: boolean;
  /** Ticks between baked keyframes. */
  stride: number;
}

/** Everything a {@link Clip} collects before it compiles. */
export interface ClipState {
  readonly dp: Datapack;
  /** The author-facing label (the display's name); used in error messages and score holders. */
  readonly label: string;
  /** Function path under the private root. */
  readonly name: string;
  readonly tracks: Track[];
  readonly events: Map<number, Emit[]>;
  durationTicks?: number;
  snapDeg?: number;
  // Which drivers were used, so unused ones aren't generated.
  usedPlay: boolean;
  usedReverse: boolean;
  usedTick: boolean;
  resolved?: Resolved;
}

/** The tracks that have anything to animate. */
export function activeTracks(clip: ClipState): Track[] {
  return clip.tracks.filter((track) => !track.empty());
}

/** Resolve the clip's duration, mode, and frame period (memoised). */
export function resolve(clip: ClipState): Resolved {
  if (clip.resolved) return clip.resolved;
  const tracks = activeTracks(clip);
  if (tracks.length === 0) throw new Error(`Clip "${clip.label}" has no tracks.`);

  const modes = new Set(tracks.map((track) => track.mode));
  if (modes.has("smooth") && modes.has("frame")) {
    throw new Error(
      `Clip "${clip.label}" mixes a native-tween track with a baked one - split them ` +
        `into separate clips (or a Cutscene).`,
    );
  }
  const mode = modes.has("frame") ? "frame" : "smooth";

  const maxLen = Math.max(0, ...tracks.map((track) => track.length()));
  const pureSpinRev = tracks.length === 1 ? tracks[0].revolution() : undefined;
  let duration = clip.durationTicks ?? (maxLen > 0 ? maxLen : (pureSpinRev ?? 20));
  duration = Math.max(duration, maxLen, 1);

  // A pure spin can loop one revolution of frames; events need a full bake.
  const cycling =
    mode === "frame" && pureSpinRev !== undefined && clip.events.size === 0;
  if (clip.snapDeg !== undefined && pureSpinRev !== undefined) {
    duration = snapDuration(clip, duration, pureSpinRev);
  }
  const period = cycling ? pureSpinRev! : duration;
  // Events fire inside frames, so they keep one frame per tick.
  const stride =
    mode === "frame" && clip.events.size === 0
      ? Math.min(...tracks.map((track) => track.stride()))
      : 1;
  clip.resolved = { duration, mode, period, cycling, stride };
  return clip.resolved;
}

/** Adjusts `duration` so a spin's last frame lands on a multiple of `snapDeg`. */
function snapDuration(clip: ClipState, duration: number, framesPerRev: number): number {
  const framesPerSnap = (clip.snapDeg! * framesPerRev) / 360;
  if (
    !Number.isInteger(framesPerSnap) ||
    framesPerSnap <= 0 ||
    framesPerRev % framesPerSnap !== 0
  ) {
    throw new Error(
      `snap(${clip.snapDeg}) doesn't divide the spin evenly (${360 / framesPerRev}°/frame). Use a ` +
        `snap that's a multiple of the per-frame step.`,
    );
  }
  const rest = (((duration - 1) % framesPerRev) + framesPerRev) % framesPerRev;
  const snapped = Math.round(rest / framesPerSnap) * framesPerSnap;
  return Math.max(1, duration + (snapped - rest));
}
