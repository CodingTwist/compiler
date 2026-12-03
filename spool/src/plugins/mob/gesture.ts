// Gestures: one-shot rig animations, their defaults and pose timeline.
import { addVec3, mulQuat, rotateAboutPivot, round6 } from "@helix-mc/helix";
import type { Detector, DisplayValue, Quat, Transform, Vec3 } from "@helix-mc/helix";
import type { MobTick } from "./types";

/**
 * A one-shot animation of rig members, e.g. a swing or a head tilt.
 *
 * Snaps to a rotation about a pivot, then interpolates back to rest.
 */
export interface Gesture<S extends string = never> {
  /** Which members move, as indices into the model's `members()` (root is 0). */
  members: number[];
  /** What they turn about, in the model's own coordinates (the group `offset` is added for you). */
  pivot: Vec3;
  /**
   * The rotation to raise to.
   *
   * An array is a sequence, one pose per poll, used for rotations too big for one snap (a
   * spin). `cooldown` must be longer than the number of steps.
   */
  rotate: Quat | Quat[];
  /**
   * A rotation held for the whole gesture that turns members in place without moving them.
   *
   * Put it in `rotate` instead and the members' positions rotate too.
   */
  tilt?: Quat;
  /** Ticks the first pose takes to ease in, and how long it's held. Default `0`. */
  rise?: number;
  /** Extra polls to hold the last pose before falling back. Default `0`. Needs a long enough cooldown. */
  linger?: number;
  /** Ticks the fall takes (default `4`). A feel knob - shorter is snappier. */
  fall?: number;
  /** Ticks before it can fire again (default `20`). Ignored for manual calls. */
  cooldown?: number;
  /** When it fires, evaluated as the mob at its own position. Omit for manual-only. */
  when?: Detector;
  /**
   * Commands run with the gesture, as and at the mob, e.g. the hit that goes with a swing.
   *
   * See {@link fireAfter} to land it later in the animation.
   */
  onFire?: MobTick<S>;
  /** Ticks after the raise that {@link onFire} runs. Default `0`. Must land inside the cooldown. */
  fireAfter?: number;
  /** Commands run {@link recoverAfter} ticks after the raise, e.g. reloading a crossbow. Must land inside the cooldown. */
  onRecover?: MobTick<S>;
  /** Ticks after the raise that {@link onRecover} lands. Default `0`. */
  recoverAfter?: number;
}

/** A {@link Gesture} with its defaults filled in and its timeline worked out. */
export interface ResolvedGesture<S extends string = never> extends Omit<
  Gesture<S>,
  "rise" | "linger" | "fall" | "cooldown" | "fireAfter" | "recoverAfter"
> {
  name: string;
  rise: number;
  linger: number;
  fall: number;
  cooldown: number;
  fireAfter: number;
  recoverAfter: number;
  /** The poses, as a sequence - the single-quat form is the one-step case. */
  steps: Quat[];
  /** Walked down the cooldown clock, rather than dropped by the raised tag on the next poll. */
  sequenced: boolean;
  /** Every pose write, in polls after the raise. */
  schedule: PoseWrite[];
}

/** One pose write: `orientation` is held (or rest, for `undefined`) from `poll`, easing over `duration` ticks. */
export interface PoseWrite {
  poll: number;
  orientation: Quat | undefined;
  duration: number;
}

/** Fills in a gesture's defaults and checks every timed part lands inside its cooldown. */
export function resolveGesture<S extends string>(
  name: string,
  gesture: Gesture<S>,
  tickEvery: number,
): ResolvedGesture<S> {
  const steps = Array.isArray(gesture.rotate[0])
    ? (gesture.rotate as Quat[])
    : [gesture.rotate as Quat];
  const resolved: ResolvedGesture<S> = {
    ...gesture,
    name,
    rise: gesture.rise ?? 0,
    linger: gesture.linger ?? 0,
    fall: gesture.fall ?? 4,
    cooldown: gesture.cooldown ?? 20,
    fireAfter: gesture.fireAfter ?? 0,
    recoverAfter: gesture.recoverAfter ?? 0,
    steps,
    sequenced: steps.length > 1 || (gesture.linger ?? 0) > 0,
    schedule: [],
  };
  resolved.schedule = poseSchedule(resolved, tickEvery);

  // The cooldown is the clock steps and delays are counted on, so it must outlast them.
  const end = resolved.schedule.at(-1)!.poll;
  if (resolved.sequenced && resolved.cooldown <= end) {
    throw new Error(
      `Gesture "${name}" comes home ${end} polls in (steps, rise hold and linger) but has a cooldown of ${resolved.cooldown} - the cooldown is the step clock, so it must be longer.`,
    );
  }
  const delays: [string, number, boolean][] = [
    ["fires its hit", resolved.fireAfter, resolved.fireAfter > 0],
    ["recovers", resolved.recoverAfter, !!resolved.onRecover],
  ];
  for (const [what, after, used] of delays) {
    if (used && resolved.cooldown <= after) {
      throw new Error(
        `Gesture "${name}" ${what} ${after} ticks in but has a cooldown of ${resolved.cooldown} - the cooldown is the clock the delay is counted on, so it must be longer.`,
      );
    }
  }
  return resolved;
}

/**
 * Every pose write a gesture makes, in polls after the raise.
 *
 * The emitter and the preview both read this, so the preview matches the game.
 */
function poseSchedule(
  gesture: ResolvedGesture<string>,
  tickEvery: number,
): PoseWrite[] {
  // Only `rise` beyond 1 holds the first pose longer, so `rise: 0` output is unchanged.
  const hold = Math.max(0, gesture.rise - 1);
  const later = gesture.steps
    .slice(1)
    .map((orientation, step) => ({ poll: hold + step + 1, orientation, duration: tickEvery }));
  return [
    { poll: 0, orientation: gesture.steps[0], duration: gesture.rise },
    ...later,
    // A one-step gesture drops on the very next poll: its hold never applies.
    {
      poll: gesture.sequenced ? hold + gesture.steps.length + gesture.linger : 1,
      orientation: undefined,
      duration: gesture.fall,
    },
  ];
}

/** A member's transform while holding `orientation`, or its rest pose for `undefined`. */
export function memberPose(
  model: DisplayValue,
  gesture: ResolvedGesture<string>,
  member: number,
  orientation: Quat | undefined,
): Transform {
  const rest = model.members()[member]?.transform;
  if (!rest)
    throw new Error(`Gesture member ${member} is not a member of the model.`);
  if (!orientation) return rest;
  // Rotating about the pivot moves the position and turns the orientation.
  return {
    ...rest,
    translation: rotateAboutPivot(
      rest.translation ?? [0, 0, 0],
      addVec3(gesture.pivot, model.getOffset()),
      orientation,
    ).map(round6) as Vec3,
    leftRotation: mulQuat(
      gesture.tilt ? mulQuat(orientation, gesture.tilt) : orientation,
      rest.leftRotation ?? [0, 0, 0, 1],
    ).map(round6) as Quat,
  };
}
