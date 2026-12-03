// Display NBT: one member's transform, a pose update, and the whole group to summon.
import {
  BlockDisplay,
  DisplayBase,
  Interaction,
  ItemDisplay,
} from "../entities.generated";
import type { IdentifiedEntityNbt } from "../entity-nbt";
import { Float, NbtInput } from "../nbt";
import { EntityType } from "../resource.generated";
import type { Quat, Vec3 } from "../transform-math";
import type {
  DisplayChild,
  DisplayContent,
  DisplayState,
  Transform,
} from "./types";

/** The display entity type for a member's content. */
export const entityFor = (kind: DisplayContent["kind"]): EntityType =>
  kind === "block" ? EntityType.BLOCK_DISPLAY : EntityType.ITEM_DISPLAY;

const IDENTITY_QUAT: Quat = [0, 0, 0, 1];
const UNIT_SCALE: Vec3 = [1, 1, 1];

function transformNbt(transform: Transform): NbtInput {
  const vec = (values: Vec3 | Quat) => values.map(Float);
  return {
    left_rotation: vec(transform.leftRotation ?? IDENTITY_QUAT),
    right_rotation: vec(transform.rightRotation ?? IDENTITY_QUAT),
    scale: vec(transform.scale ?? UNIT_SCALE),
    translation: vec(transform.translation ?? [0, 0, 0]),
  };
}

/**
 * One member's transform as display NBT for `data merge`. `interpolationDuration` 0 snaps.
 * Matches the summon NBT, so a pose from `DisplayValue.members` lands exactly on the
 * original.
 */
export function displayPose(transform: Transform, interpolationDuration = 0) {
  return DisplayBase({
    transformation: transformNbt(transform),
    startInterpolation: 0,
    interpolationDuration,
  });
}

/**
 * The `block_display` NBT to summon, built through the entity schema.
 * `all` must come from `members()`, so a group `offset` reaches the emitted NBT.
 */
export function groupNbt(
  all: DisplayChild[],
  state: DisplayState,
): IdentifiedEntityNbt {
  const tags = (suffix: string) =>
    state.name ? [state.name, `${state.name}_${suffix}`] : undefined;

  const hitboxNbt = (): IdentifiedEntityNbt[] =>
    state.hitbox
      ? [
          Interaction({
            width: state.hitbox.width,
            height: state.hitbox.height,
            response: state.hitbox.response,
            tags: tags("hitbox"),
          }).asPassenger(),
        ]
      : [];

  const member = (child: DisplayChild, idx: number): IdentifiedEntityNbt => {
    // A passenger names its own entity type; the root's comes from the summon.
    const riders =
      idx === 0
        ? [...all.slice(1).map((rider, i) => member(rider, i + 1)), ...hitboxNbt()]
        : [];
    const common = {
      transformation: transformNbt(child.transform),
      brightness: state.brightness,
      interpolationDuration: state.interpolation,
      teleportDuration: state.teleportDuration,
      tags: tags(String(idx)),
      passengers: riders.length > 0 ? riders : undefined,
    };
    // Content first, so a block group renders byte-identically to before items existed.
    const nbt =
      child.content.kind === "block"
        ? BlockDisplay({ blockState: child.content.block, ...common })
        : ItemDisplay({
            item: child.content.item.stackNbt(),
            itemDisplay: child.content.context,
            ...common,
          });
    return idx === 0 ? nbt : nbt.asPassenger();
  };
  return member(all[0], 0);
}
