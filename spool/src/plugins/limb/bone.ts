// Bones: block displays on the rig, each stretched along one span of the solved chain.
import {
  BlockDisplay,
  Byte,
  EntityType,
  Float,
  Nbt,
  Range,
  Relation,
  Selector,
  StorageData,
  Unit,
  math,
} from "@helix-mc/helix";
import type {
  FunctionContext,
  ListView,
  Score,
  ScoreVec3,
} from "@helix-mc/helix";
import type { LimbState } from "./state";

/** One bone's stored display NBT, merged onto it whole. */
export interface BoneFrame {
  transformation: { translation: number[]; left_rotation: number[] };
  start_interpolation: number;
}

/** The solved bone frames, by bone key. */
const frames = (state: LimbState) =>
  StorageData<Record<string, BoneFrame>>(state.frames);

/**
 * Writes the turn that points +z along `direction` into the `left_rotation` list `rotation`.
 *
 * The shortest turn: axis +z x d, with |d| + d.z for the half angle, normalised. `scratch` holds working values.
 * The list must already hold four floats.
 */
export function aimRotation(
  asRoot: FunctionContext,
  rotation: ListView<number>,
  direction: ScoreVec3,
  scratch: Score,
): void {
  math`len(${direction}) + ${direction.z}`.into(scratch, asRoot);
  // z stays 0: the turn's axis is always level.
  const stored = [0, 1, 3];
  asRoot
    .if(scratch.greaterThan(0.001), (asRootAimed) => {
      const length = math`len(${direction.y}, ${direction.x}, ${scratch})`;
      [
        math`-${direction.y} / ${length}`,
        math`${direction.x} / ${length}`,
        math`${scratch} / ${length}`,
      ].forEach((part, i) =>
        rotation.index(stored[i]).setResult(
          (asStoring) =>
            asStoring
              .compute()
              .defaultFloat(part.floatProvider, Unit.TEN_THOUSANDTHS),
          { type: "float", scale: 1 / Unit.TEN_THOUSANDTHS },
        ),
      );
    })
    // Pointing straight down -z, or no length at all: half a turn about y.
    .else(() => rotation.set([0, 1, 0, 0].map(Float)));
}

/** Sets every frame to its initial value, so the stores into them keep their types. */
export function resetFrames(state: LimbState): void {
  const frame = Nbt({
    transformation: {
      translation: [0, 0, 0].map(Float),
      left_rotation: [0, 0, 0, 1].map(Float),
    },
    start_interpolation: Byte(0),
  });
  state.opts.legs.forEach((_, leg) =>
    state.opts.bones.forEach((_, bone) =>
      frames(state)[state.boneKey(leg, bone)].set(frame),
    ),
  );
}

/** Stores leg `leg`'s solved bones into their frames: each starts at its joint and points at the next. */
export function storeFrames(
  state: LimbState,
  asRoot: FunctionContext,
  leg: number,
): void {
  state.opts.bones.forEach((_, bone) => {
    const frame = frames(state)[state.boneKey(leg, bone)].transformation;
    const from = state.joints[bone];
    from.components.forEach((score, axis) =>
      frame.translation.index(axis).set(score, "float"),
    );
    math`${state.joints[bone + 1]} - ${from}`.into(state.direction, asRoot);
    aimRotation(asRoot, frame.left_rotation, state.direction, state.scratch);
  });
}

/**
 * Summons every bone at the executing body and mounts it on the body's rig root.
 * On the root rather than the body, since a vanilla mob seats one passenger.
 */
export function summonBones(state: LimbState, asRoot: FunctionContext): void {
  const { name, block, bones, thickness = 0.08 } = state.opts;
  const fresh = `${name}.new`;
  const root = `${name}.root`;
  asRoot.self.on(Relation.PASSENGERS, (asPassenger) =>
    asPassenger.self.tags.add(root),
  );
  state.opts.legs.forEach((_, leg) =>
    bones.forEach((length, bone) =>
      asRoot.summon(
        BlockDisplay({
          blockState: block,
          tags: [fresh, state.boneTag(leg, bone)],
          teleportDuration: 2,
          interpolationDuration: 2,
          transformation: {
            leftRotation: [0, 0, 0, 1],
            rightRotation: [0, 0, 0, 1],
            translation: [0, 0, 0],
            // ponytail: the block's corner sits on the joint, so bones are off by half their width.
            scale: [thickness, thickness, length],
          },
        }),
      ),
    ),
  );
  const near = Range.atMost(2);
  // The root sits mountY up and the ride runs as a bone at the body's feet, so reach past the seat.
  const seat = Range.atMost((state.opts.mountY ?? 0) + 2);
  Selector.allEntities()
    .type(EntityType.BLOCK_DISPLAY)
    .tag(fresh)
    .distance(near)
    .forEach(
      (asBone) => {
        asBone.self.vehicle.set(
          Selector.allEntities().tag(root).distance(seat).limit(1),
        );
        asBone.self.tags.remove(fresh);
      },
      { at: false },
    );
  asRoot.self.on(Relation.PASSENGERS, (asRider) =>
    asRider.self.tags.remove(root),
  );
  asRoot.self.tags.add(state.boned);
}

/**
 * Merges each bone's frame onto it, on a body whose legs moved. As the body: bones ride its rig root.
 * Never on a still body: a restart with no new pose replays the bone's last move on the client, so the leg twitches.
 */
export function poseBones(state: LimbState, asRoot: FunctionContext): void {
  asRoot.if(state.moved.equal(1), (asRootMoved) =>
    state.opts.legs.forEach((_, leg) =>
      state.opts.bones.forEach((_, bone) =>
        asRootMoved
          .execute()
          .on(Relation.PASSENGERS)
          .on(Relation.PASSENGERS, asRootMoved.self.tag(state.boneTag(leg, bone)))
          // ponytail: one passenger scan per bone; one dispatch per passenger if legs get many bones.
          .run((asBone) =>
            asBone.self.data.mergeAll(frames(state)[state.boneKey(leg, bone)]),
          ),
      ),
    ),
  );
}
