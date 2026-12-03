// Bones: block displays on the rig, each stretched along one span of the solved chain.
import {
  BlockDisplay,
  Byte,
  EntityType,
  Float,
  Nbt,
  NbtPath,
  Range,
  Relation,
  Selector,
  Unit,
  math,
} from "@helix-mc/helix";
import type {
  FunctionContext,
  Score,
  ScoreVec3,
  Storage,
} from "@helix-mc/helix";
import type { LimbState } from "./state";

/**
 * Writes the turn that points +z along `direction` into the `left_rotation` list at `path` in `storage`.
 *
 * The shortest turn: axis +z x d, with |d| + d.z for the half angle, normalised. `scratch` holds working values.
 * The list must already hold four floats.
 */
export function aimRotation(
  asRoot: FunctionContext,
  storage: Storage,
  path: string,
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
        asRootAimed
          .execute()
          .storeResultStorage(
            storage,
            NbtPath(`${path}[${stored[i]}]`),
            "float",
            1 / Unit.TEN_THOUSANDTHS,
          )
          .run((asStoring) =>
            asStoring
              .compute()
              .defaultFloat(part.floatProvider, Unit.TEN_THOUSANDTHS),
          ),
      );
    })
    // Pointing straight down -z, or no length at all: half a turn about y.
    .else((asRootDown) =>
      asRootDown
        .storage(storage)
        .set(NbtPath(path), Nbt([0, 1, 0, 0].map(Float))),
    );
}

/** The frames' initial value, so the stores into them keep their types. */
export function framesInit(state: LimbState) {
  const frame = {
    transformation: {
      translation: [0, 0, 0].map(Float),
      left_rotation: [0, 0, 0, 1].map(Float),
    },
    start_interpolation: Byte(0),
  };
  const all: Record<string, typeof frame> = {};
  state.opts.legs.forEach((_, leg) =>
    state.opts.bones.forEach(
      (_, bone) => (all[state.boneKey(leg, bone)] = frame),
    ),
  );
  return Nbt(all);
}

/** Stores leg `leg`'s solved bones into their frames: each starts at its joint and points at the next. */
export function storeFrames(
  state: LimbState,
  asRoot: FunctionContext,
  leg: number,
): void {
  state.opts.bones.forEach((_, bone) => {
    const key = state.boneKey(leg, bone);
    const from = state.joints[bone];
    from.components.forEach((score, axis) =>
      asRoot
        .execute()
        .storeResultStorage(
          state.frames,
          NbtPath(`${key}.transformation.translation[${axis}]`),
          "float",
          1 / score.scale,
        )
        .run((asRootStoring) => score.get(asRootStoring)),
    );
    math`${state.joints[bone + 1]} - ${from}`.into(state.direction, asRoot);
    aimRotation(
      asRoot,
      state.frames,
      `${key}.transformation.left_rotation`,
      state.direction,
      state.scratch,
    );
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
  asRoot
    .execute()
    .on(Relation.PASSENGERS)
    .run((asPassenger) => asPassenger.self.tags.add(root));
  state.opts.legs.forEach((_, leg) =>
    bones.forEach((length, bone) =>
      asRoot.summon(
        BlockDisplay({
          blockState: block,
          tags: [fresh, state.boneTag(leg, bone)],
          teleportDuration: 2,
          interpolationDuration: 2,
          transformation: Nbt({
            left_rotation: [0, 0, 0, 1].map(Float),
            right_rotation: [0, 0, 0, 1].map(Float),
            translation: [0, 0, 0].map(Float),
            // ponytail: the block's corner sits on the joint, so bones are off by half their width.
            scale: [thickness, thickness, length].map(Float),
          }),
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
  asRoot
    .execute()
    .on(Relation.PASSENGERS)
    .run((asRider) => asRider.self.tags.remove(root));
  asRoot.self.tags.add(state.boned);
}

/** Merges each bone's frame onto it. As the body: bones ride its rig root. */
export function poseBones(state: LimbState, asRoot: FunctionContext): void {
  state.opts.legs.forEach((_, leg) =>
    state.opts.bones.forEach((_, bone) =>
      asRoot
        .execute()
        .on(Relation.PASSENGERS)
        .on(Relation.PASSENGERS, asRoot.self.tag(state.boneTag(leg, bone)))
        // ponytail: one passenger scan per bone; one dispatch per passenger if legs get many bones.
        .run((asBone) =>
          asBone.self.data.merge(
            NbtPath("{}"),
            asBone.storage(state.frames).at(NbtPath(state.boneKey(leg, bone))),
          ),
        ),
    ),
  );
}
