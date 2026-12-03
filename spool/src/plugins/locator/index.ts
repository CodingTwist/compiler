/**
 * A marker for reaching positions held in scores, which no command takes without macros.
 *
 *   const loc = locator(dp);
 *   loc.ensure(asCaller);
 *   loc.moveTo(asCaller, point);                       // point: ScoreVec3.scaled(1000)
 *   asCaller.execute().at(loc.selector()).run(...);
 *
 * One per pack, moved and used within the same function, so callers can share it.
 */
import {
  Datapack,
  Double,
  Marker,
  Nbt,
  NbtPath,
  Path,
  Pos,
  Selector,
  Detect,
} from "@helix-mc/helix";
import type { FunctionContext, ScoreVec3 } from "@helix-mc/helix";

/** The handle {@link locator} returns. */
export interface Locator {
  /** The marker, by UUID. */
  selector(): Selector;
  /** Summons the marker here if it's missing. */
  ensure(asCaller: FunctionContext): void;
  /** Moves the marker to `point`, read at its scale: three storage stores and one entity write. */
  moveTo(asCaller: FunctionContext, point: ScoreVec3): void;
  /** Moves the marker to the executing entity's eyes. */
  toEyes(asCaller: FunctionContext): void;
  /** Moves the marker to the execution position, e.g. at the end of an `execute` aim chain. */
  toHere(asCaller: FunctionContext): void;
  /** Reads the marker's position into `into`, at its scale. */
  read(asCaller: FunctionContext, into: ScoreVec3): void;
}

const UUID = "6c6f63-0-0-0-1";
const UUID_INTS: [number, number, number, number] = [0x6c6f63, 0, 0, 1];
const BUFFER = NbtPath("pos");

const locators = new WeakMap<Datapack, Locator>();

/** The pack's locator marker. */
export function locator(dp: Datapack): Locator {
  const existing = locators.get(dp.root);
  if (existing) return existing;
  const storage = dp.storage("locator");
  // Indexed stores only write into a list that already exists.
  dp.root
    .plugin("locator")
    .createFunction("init", "load")
    .build((asCaller) =>
      asCaller
        .storage(storage)
        .mergeAll(Nbt({ pos: [Double(0), Double(0), Double(0)] })),
    );
  const selector = () => Selector.uuid(UUID);
  const loc: Locator = {
    selector,
    ensure: (asCaller) =>
      asCaller.if(Detect.noEntity(selector()), (asCallerNoMarker) =>
        asCallerNoMarker.summon(Marker({ uuid: UUID_INTS }), Pos.here()),
      ),
    moveTo(asCaller, point) {
      const scale = point.x.scale;
      point.components.forEach((score, axis) =>
        asCaller
          .execute()
          .storeResultStorage(storage, BUFFER.index(axis), "double", 1 / scale)
          .run((asCallerStoring) => score.get(asCallerStoring)),
      );
      selector().data.set(
        Path.Entity.Pos,
        asCaller.storage(storage).at(BUFFER),
      );
    },
    toEyes: (asCaller) =>
      asCaller
        .execute()
        .eyes()
        .run(() => void selector().pos.set(Pos.here())),
    toHere: () => void selector().pos.set(Pos.here()),
    read: (asCaller, into) => into.set(selector().pos, { ctx: asCaller }),
  };
  locators.set(dp.root, loc);
  return loc;
}
