/**
 * A marker for reaching positions held in scores, which no command takes without macros.
 *
 *   const loc = locator(dp);
 *   loc.ensure(asCaller);
 *   loc.moveTo(asCaller, point);                       // point: ScoreVec3.scaled(1000)
 *   asCaller.atEntity(loc.selector(), ...);
 *
 * One per pack, moved and used within the same function, so callers can share it.
 */
import {
  Datapack,
  Double,
  Marker,
  Nbt,
  Pos,
  Selector,
  StorageData,
  Detect,
} from "@helix-mc/helix";
import type {
  EntitySnapshot,
  FunctionContext,
  ScoreVec3,
} from "@helix-mc/helix";

/** The handle {@link locator} returns. */
export interface Locator {
  /** The marker, by UUID. */
  selector(): Selector;
  /** Summons the marker here if it's missing. */
  ensure(asCaller: FunctionContext): void;
  /** Moves the marker to `point`, read at its scale: three storage stores and one entity write. */
  moveTo(asCaller: FunctionContext, point: ScoreVec3): void;
  /** Moves the marker to the executing entity's eyes, turned to the execution rotation so a snapshot carries the look too. */
  toEyes(asCaller: FunctionContext): void;
  /** Moves the marker to the execution position, e.g. at the end of an `execute` aim chain. */
  toHere(asCaller: FunctionContext): void;
  /** Copies the marker into storage, so several of its values cost one entity read. */
  snapshot(): EntitySnapshot;
  /** Reads the marker's position into `into`, at its scale. */
  read(asCaller: FunctionContext, into: ScoreVec3): void;
}

const UUID = "6c6f63-0-0-0-1";
const UUID_INTS: [number, number, number, number] = [0x6c6f63, 0, 0, 1];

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
  /** Where `moveTo` assembles the position before one write to the marker. */
  const buffer = () => StorageData<{ pos: number[] }>(storage).pos;
  const selector = () => Selector.uuid(UUID);
  const loc: Locator = {
    selector,
    ensure: (asCaller) =>
      asCaller.if(Detect.noEntity(selector()), (asCallerNoMarker) =>
        asCallerNoMarker.summon(Marker({ uuid: UUID_INTS }), Pos.here()),
      ),
    moveTo(_asCaller, point) {
      point.components.forEach((score, axis) =>
        buffer().index(axis).set(score, "double"),
      );
      selector().pos.list.set(buffer());
    },
    toEyes: (asCaller) =>
      asCaller
        .execute()
        .eyes()
        .run(
          () =>
            void selector().pos.set(Pos.here(), { rotation: Pos.rel(0, 0) }),
        ),
    toHere: () => void selector().pos.set(Pos.here()),
    snapshot: () => selector().snapshot(storage),
    read: (asCaller, into) => into.set(loc.snapshot().pos, { ctx: asCaller }),
  };
  locators.set(dp.root, loc);
  return loc;
}
