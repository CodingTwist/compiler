// The display-model transform track: move, scale, rotateTo and spin.
import {
  DecomposedTransformation,
  DisplayBase,
  Float,
  quat,
  rotateAboutPivot,
  round6,
} from "@helix-mc/helix";
import type { FunctionContext, Vec3, Quat, Axis } from "@helix-mc/helix";
import type { ModelTarget } from "../targets";
import { lerpVec3 } from "../value";
import type { Track, TrackMode } from "./types";

const IDENTITY_QUAT: Quat = [0, 0, 0, 1];

/**
 * How far a spun member may stray from its true arc between keyframes, in blocks.
 * Interpolation moves translation in a straight line, cutting the arc by r(1 - cos(a/2)).
 */
const MAX_CHORD_SAG = 1 / 32;
/** Largest spin angle one keyframe may cover; slerp takes the short way past 180 deg. */
const MAX_KEYFRAME_DEG = 90;

/** Build the per-member transform NBT for one baked frame. */
function transformNbt(
  translation: Vec3,
  scale: Vec3,
  left: Quat,
  interpDuration: number,
) {
  const toFloat = (value: number) => Float(round6(value));
  return DisplayBase({
    // Rotations are plain lists in the schema, so they need their own `f` suffix.
    transformation: DecomposedTransformation({
      leftRotation: left.map(toFloat),
      rightRotation: IDENTITY_QUAT.map(toFloat),
      scale: scale.map(round6),
      translation: translation.map(round6),
    }),
    startInterpolation: 0,
    interpolationDuration: interpDuration,
  });
}

/**
 * Animates a display model's transform: `move`, `scale`, `rotateTo` and `spin`.
 * Spins are frame-baked; everything else tweens natively unless `.bake()` is set.
 */
export class TransformTrack implements Track {
  private moveDelta?: Vec3;
  private scaleTo?: Vec3;
  private rotateToQ?: Quat;
  private spinAxis?: Axis;
  private spinDegPerTick = 0;
  private forced?: TrackMode;

  constructor(private readonly target: ModelTarget) {}

  /** Moves every member by `delta` blocks over the clip. */
  move(delta: Vec3): this {
    this.moveDelta = delta;
    return this;
  }
  /** Scales every member to `to` over the clip. */
  scale(to: Vec3): this {
    this.scaleTo = to;
    return this;
  }
  /** Turns every member to rotation `orientation` over the clip. */
  rotateTo(orientation: Quat): this {
    this.rotateToQ = orientation;
    return this;
  }
  /** Spins the model about its pivot on `axis`, at `degPerTick` degrees per tick. */
  spin(axis: Axis, degPerTick: number): this {
    if (!Number.isFinite(degPerTick) || degPerTick === 0) {
      throw new Error(
        `spin speed must be a nonzero number (got ${degPerTick}).`,
      );
    }
    this.spinAxis = axis;
    this.spinDegPerTick = degPerTick;
    return this;
  }
  /** Force per-tick baked frames even for an otherwise-tweenable track. */
  bake(): this {
    this.forced = "frame";
    return this;
  }
  /** Force the native-interpolation path (rejected if the track spins). */
  smooth(): this {
    if (this.spinAxis)
      throw new Error(
        "a spinning track cannot be .smooth() - spins must bake.",
      );
    this.forced = "smooth";
    return this;
  }

  empty(): boolean {
    return (
      !this.moveDelta &&
      !this.scaleTo &&
      !this.rotateToQ &&
      this.spinAxis === undefined
    );
  }

  private get isPureSpin(): boolean {
    return (
      this.spinAxis !== undefined &&
      !this.moveDelta &&
      !this.scaleTo &&
      !this.rotateToQ
    );
  }

  get mode(): TrackMode {
    if (this.forced) return this.forced;
    return this.spinAxis ? "frame" : "smooth";
  }

  length(): number {
    return 0; // spans the clip's duration, no intrinsic keyframe length
  }

  revolution(): number | undefined {
    return this.isPureSpin
      ? Math.max(1, Math.round(360 / Math.abs(this.spinDegPerTick)))
      : undefined;
  }

  stride(): number {
    if (this.forced || this.spinAxis === undefined) return 1;
    const { members, pivot } = this.target;
    const radius = Math.max(
      0,
      ...members.map((member) =>
        Math.hypot(...member.translation.map((coord, axis) => coord - pivot[axis])),
      ),
    );
    const sagDeg =
      radius > MAX_CHORD_SAG
        ? 2 * Math.acos(1 - MAX_CHORD_SAG / radius) * (180 / Math.PI)
        : 180;
    const maxDeg = Math.min(MAX_KEYFRAME_DEG, sagDeg);
    return Math.max(1, Math.floor(maxDeg / Math.abs(this.spinDegPerTick)));
  }

  period(duration: number): number {
    const rev = this.revolution();
    return rev ?? Math.max(1, duration);
  }

  emitFrame(
    asCaller: FunctionContext,
    frame: number,
    period: number,
    duration: number,
    interp: number,
  ): void {
    // A pure spin steps by an exact fraction of a revolution so it loops seamlessly.
    const rev = this.revolution();
    const angle =
      this.spinAxis === undefined
        ? 0
        : rev !== undefined
          ? frame * (360 / rev) * Math.sign(this.spinDegPerTick)
          : frame * this.spinDegPerTick;
    const spin = this.spinAxis ? quat(this.spinAxis, angle) : IDENTITY_QUAT;
    // Ramp progress 0..1 across the played duration (move/scale only).
    const progress = duration <= 1 ? 1 : frame / (duration - 1);

    for (const member of this.target.members) {
      const moved: Vec3 = this.moveDelta
        ? [
            member.translation[0] + this.moveDelta[0] * progress,
            member.translation[1] + this.moveDelta[1] * progress,
            member.translation[2] + this.moveDelta[2] * progress,
          ]
        : member.translation;
      const translation = this.spinAxis
        ? rotateAboutPivot(moved, this.target.pivot, spin)
        : moved;
      const scale = this.scaleTo ? lerpVec3(member.scale, this.scaleTo, progress) : member.scale;
      const left = this.spinAxis ? spin : member.leftRotation;
      member.selector.data.mergeAll(transformNbt(translation, scale, left, interp));
    }
  }

  emitSmooth(asCaller: FunctionContext, duration: number, reverse: boolean): void {
    for (const member of this.target.members) {
      const translation: Vec3 =
        reverse || !this.moveDelta
          ? member.translation
          : [
              member.translation[0] + this.moveDelta[0],
              member.translation[1] + this.moveDelta[1],
              member.translation[2] + this.moveDelta[2],
            ];
      const scale = reverse ? member.scale : (this.scaleTo ?? member.scale);
      const left = reverse
        ? member.leftRotation
        : (this.rotateToQ ?? member.leftRotation);
      member.selector.data.mergeAll(
        transformNbt(translation, scale, left, duration),
      );
    }
  }
}
