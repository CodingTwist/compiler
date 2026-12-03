// The rig and gesture timelines as plain data, for the preview page.
import { addVec3 } from "@helix-mc/helix";
import type { DisplayValue, Quat, Transform, Vec3 } from "@helix-mc/helix";
import { memberPose, type ResolvedGesture } from "../gesture";

/** A mob rig as the game sees it: each member's rest transform, and every write each gesture makes. */
export interface MobPreview {
  tickEvery: number;
  /** The model's group offset - gesture pivots here include it, authored ones don't. */
  offset: Vec3;
  members: { kind: "item" | "block"; id: string; transform: Transform }[];
  gestures: {
    name: string;
    pivot: Vec3;
    members: number[];
    steps: Quat[];
    tilt?: Quat;
    rise: number;
    linger: number;
    fall: number;
    writes: {
      tick: number;
      duration: number;
      poses: Record<number, Transform>;
    }[];
  }[];
}

/** The model and every gesture's pose timeline, resolved to plain transforms. */
export function mobPreview(
  model: DisplayValue,
  gestures: ResolvedGesture<string>[],
  tickEvery: number,
): MobPreview {
  const members = model.members().map(({ content, transform }) => ({
    kind: content.kind,
    id:
      content.kind === "item" ? content.item.baseId() : content.block.baseId(),
    transform,
  }));
  return {
    tickEvery,
    offset: model.getOffset(),
    members,
    gestures: gestures.map((gesture) => ({
      name: gesture.name,
      pivot: addVec3(gesture.pivot, model.getOffset()),
      members: gesture.members,
      steps: gesture.steps,
      tilt: gesture.tilt,
      rise: gesture.rise,
      linger: gesture.linger,
      fall: gesture.fall,
      writes: gesture.schedule.map((write) => ({
        tick: write.poll * tickEvery,
        duration: write.duration,
        poses: Object.fromEntries(
          gesture.members.map((member) => [member, memberPose(model, gesture, member, write.orientation)]),
        ),
      })),
    })),
  };
}
