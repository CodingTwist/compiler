// `EntitySnapshot`: an entity's NBT copied to storage, read through the same views as the entity.
import type { NbtTargetSpec } from "../../../commands/data_op";
import { NbtPath } from "../../../values/nbt/path";
import type { Storage } from "../../../values/storage";
import { RotationView, Vec3View } from "./vectors";

/** Where in its storage a snapshot keeps the entity's NBT. */
export const SNAPSHOT_PATH = NbtPath("entity");

/**
 * An entity's NBT as copied by `sel.snapshot(storage)`. Reads come from the copy, so they
 * don't save the entity again.
 */
export class EntitySnapshot {
  private readonly target: NbtTargetSpec;

  /** @internal */
  constructor(storage: Storage) {
    this.target = { kind: "storage", locator: storage };
  }

  /** The entity's position (`Pos`), in blocks. */
  get pos(): Vec3View {
    return new Vec3View(this.target, SNAPSHOT_PATH.child("Pos"), "double");
  }

  /** The entity's velocity (`Motion`), in blocks per tick. */
  get motion(): Vec3View {
    return new Vec3View(this.target, SNAPSHOT_PATH.child("Motion"), "double");
  }

  /** The entity's facing (`Rotation`), in degrees. */
  get rotation(): RotationView {
    return new RotationView(this.target, SNAPSHOT_PATH.child("Rotation"));
  }
}
