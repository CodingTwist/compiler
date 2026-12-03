// The generic NBT track: any path on any selector, baked per tick.
import { Float, Nbt, Selector, round6 } from "@helix-mc/helix";
import type { FunctionContext, Vec3 } from "@helix-mc/helix";
import { lerpVec3, nest, sample, type Keyframe } from "../value";
import type { Track, TrackMode } from "./types";

/** A leaf value a generic NBT track interpolates: a number or a 3-vector. */
export type NbtValue = number | Vec3;

/** Animates any NBT path on any selector over keyframes. Always baked. */
export class NbtTrack implements Track {
  readonly mode: TrackMode = "frame";

  constructor(
    private readonly selector: Selector,
    private readonly path: string,
    private readonly keys: readonly Keyframe<NbtValue>[],
  ) {
    if (keys.length === 0)
      throw new Error("nbt track needs at least one keyframe.");
  }

  empty(): boolean {
    return false;
  }
  length(): number {
    return this.keys[this.keys.length - 1].tick;
  }
  period(duration: number): number {
    return Math.max(1, duration);
  }
  revolution(): undefined {
    return undefined;
  }
  stride(): number {
    return 1;
  }

  emitFrame(asCaller: FunctionContext, frame: number): void {
    const value = sample(this.keys, frame, mixNbt);
    const leaf =
      typeof value === "number"
        ? Float(round6(value))
        : (value as Vec3).map((component) => Float(round6(component)));
    this.selector.data.mergeAll(Nbt(nest(this.path, leaf)));
  }

  emitSmooth(): void {
    throw new Error("NbtTrack is frame-only.");
  }
}

function mixNbt(from: NbtValue, to: NbtValue, progress: number): NbtValue {
  if (typeof from === "number" && typeof to === "number") return from + (to - from) * progress;
  return lerpVec3(from as Vec3, to as Vec3, progress);
}
