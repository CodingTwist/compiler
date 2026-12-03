import {
  and,
  Block,
  Byte,
  Detect,
  EntityType,
  Item,
  ItemEntity,
  NbtPath,
  Pos,
  Range,
  ScoreTarget,
  Selector,
  Slot,
  Sort,
} from "@helix-mc/helix";
import type { Datapack, FunctionContext } from "@helix-mc/helix";
import type { GuiState } from "./context";
import { barrelHost, VIEW } from "./host";
import type { Layout } from "./layout";
import type { BarrelEdit } from "./types";

const ANY = () => Item.ANY;
const AIR = () => Item.AIR;
/** The item being given back, while it's moved to its player. */
const GIVEN = "gui.given";
/** Every player who had the barrel open, while the nearest is picked. */
const CLOSER = "gui.closer";

/** The bodies a barrel editor adds, each run as the GUI's marker at the barrel. */
export interface BarrelEditParts {
  /** Runs every tick while open, after the slot checks. */
  run(asMarker: FunctionContext): void;
  /** Runs once as the barrel closes or breaks. */
  close(asMarker: FunctionContext): void;
}

/** Builds the editor half of a barrel GUI whose `edit.show` socket is at `showAt`. */
export function buildBarrelEdit(
  markerGroup: Datapack,
  shared: GuiState,
  layout: Layout,
  edit: BarrelEdit<string>,
  showAt: number,
): BarrelEditParts {
  const host = barrelHost;
  const at = (index: number) => host.slot(Slot.container(index));
  const show = at(showAt);
  const accepts = layout.sockets.find((sock) => sock.at === showAt)!.accepts;
  const others = layout.sockets.filter((sock) => sock.at !== showAt);
  const changed = shared.work.score(ScoreTarget("#changed"));
  // 1 while an item sits in `show`; the marker's own, since a barrel editor has no output to track.
  const held = shared.work.score(Selector.self());
  const path = NbtPath("Items").where({ Slot: Byte(showAt) });

  const clear = () => {
    for (const sock of others) at(sock.at).replace(AIR());
  };
  const leave = markerGroup.createFunction("leave").build((asMarker) => {
    clear();
    held.set(0);
    edit.onLeave?.(asMarker, host);
  });
  const arrive = markerGroup.createFunction("arrive").build((asMarker) => {
    clear();
    edit.load(asMarker, host);
    held.set(1);
  });
  // Remembered after the save, so the editor's own write isn't taken for a new item.
  // ponytail: saves every open tick; gate it on a change like the carried editor if benches get busy.
  const save = markerGroup.createFunction("save").build((asMarker) => {
    edit.save(asMarker, host);
    host.remember(asMarker, path);
  });

  const viewer = VIEW.score(ScoreTarget("#viewer"));
  const given = () =>
    Selector.allEntities().type(EntityType.ITEM).tag(GIVEN).limit(1);
  // Dropped on the barrel, then moved to the nearest player who had it open, if any is left.
  const giveBack = markerGroup.createFunction("give_back").build((asMarker) => {
    save.run();
    asMarker.summon(
      ItemEntity({
        item: Item.STONE.stackNbt(),
        tags: [GIVEN],
        pickupDelay: 0,
      }),
      Pos.rel(0, 0.6, 0),
    );
    viewer.assign(VIEW.score(Selector.self()));
    Selector.allPlayers()
      .distance(Range.atMost(8))
      .forEach(
        (asPlayer) =>
          asPlayer.if(VIEW.score(Selector.self()).equal(viewer), () =>
            Selector.self().tags.add(CLOSER),
          ),
        { at: false },
      );
    given().forEach(
      (asGiven) => {
        Selector.self().slot(Slot.CONTENTS).replace(show);
        asGiven.atEntity(
          Selector.allPlayers().tag(CLOSER).sort(Sort.NEAREST).limit(1),
          () => void Selector.self().pos.set(Pos.here()),
        );
        Selector.self().tags.remove(GIVEN);
      },
      { at: false },
    );
    show.replace(AIR());
    Selector.allPlayers().tag(CLOSER).tags.remove(CLOSER);
  });
  // Broken while open: the item and its sockets spill together, so the dropped item lets go of what it stored.
  const spilled = markerGroup.createFunction("spilled_edit").build((asSkin) => {
    const near = Selector.allEntities()
      .type(EntityType.ITEM)
      .distance(Range.atMost(1.5));
    near.forEach(
      (asNear) =>
        asNear.if(Selector.self().slot(Slot.CONTENTS).has(accepts), (asItem) =>
          edit.unload(asItem, { who: Selector.self(), slot: Slot.CONTENTS }),
        ),
      { at: false },
    );
  });

  return {
    run: (asMarker) => {
      host.remember(asMarker, path, changed);
      // An empty slot copies nothing, so it reads as unchanged; it's a change if something was there.
      asMarker.if(show.lacks(ANY()), () => {
        changed.assign(held);
        Selector.self().data.remove(NbtPath("data.out"));
      });
      asMarker.if(and(changed.equal(1), held.equal(1)), () => leave.run());
      asMarker.if(and(changed.equal(1), show.has(accepts)), () => arrive.run());
      asMarker.if(show.has(accepts), () => save.run());
    },
    close: (asMarker) => {
      // Gone, not just closed: checked before the give back, which also empties the slot.
      asMarker.if(
        and(
          Detect.notBlock(Pos.here(), Block("minecraft:barrel")),
          held.equal(1),
        ),
        () => spilled.run(),
      );
      asMarker.if(show.has(accepts), () => giveBack.run());
      asMarker.if(held.equal(1), (asMarkerHeld) => {
        clear();
        edit.onLeave?.(asMarkerHeld, host);
      });
    },
  };
}
