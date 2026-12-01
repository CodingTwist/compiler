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
  run(ctx: FunctionContext): void;
  /** Runs once as the barrel closes or breaks. */
  close(ctx: FunctionContext): void;
}

/** Builds the editor half of a barrel GUI whose `edit.show` socket is at `showAt`. */
export function buildBarrelEdit(
  g: Datapack,
  s: GuiState,
  layout: Layout,
  edit: BarrelEdit<string>,
  showAt: number,
): BarrelEditParts {
  const host = barrelHost;
  const at = (n: number) => host.slot(Slot.container(n));
  const show = at(showAt);
  const accepts = layout.sockets.find((sock) => sock.at === showAt)!.accepts;
  const others = layout.sockets.filter((sock) => sock.at !== showAt);
  const changed = s.work.score(ScoreTarget("#changed"));
  // 1 while an item sits in `show`; the marker's own, since a barrel editor has no output to track.
  const held = s.work.score(Selector.self());
  const path = NbtPath("Items").where({ Slot: Byte(showAt) });

  const clear = () => {
    for (const sock of others) at(sock.at).replace(AIR());
  };
  const leave = g.createFunction("leave").build((ctx) => {
    clear();
    held.set(0);
    edit.onLeave?.(ctx, host);
  });
  const arrive = g.createFunction("arrive").build((ctx) => {
    clear();
    edit.load(ctx, host);
    held.set(1);
  });
  // Remembered after the save, so the editor's own write isn't taken for a new item.
  // ponytail: saves every open tick; gate it on a change like the carried editor if benches get busy.
  const save = g.createFunction("save").build((ctx) => {
    edit.save(ctx, host);
    host.remember(ctx, path);
  });

  const viewer = VIEW.score(ScoreTarget("#viewer"));
  const given = () =>
    Selector.allEntities().type(EntityType.ITEM).tag(GIVEN).limit(1);
  // Dropped on the barrel, then moved to the nearest player who had it open, if any is left.
  const giveBack = g.createFunction("give_back").build((ctx) => {
    ctx.call(save);
    ctx.summon(
      ItemEntity({
        item: Item.STONE.stackNbt(),
        tags: [GIVEN],
        pickupDelay: 0,
      }),
      Pos.rel(0, 0.6, 0),
    );
    viewer.assign(VIEW.score(Selector.self()));
    ctx
      .execute()
      .as(Selector.allPlayers().distance(Range.atMost(8)))
      .ifScore(VIEW.score(Selector.self()), "=", viewer)
      .run((b) => void b.tag().add(Selector.self(), CLOSER));
    ctx
      .execute()
      .as(given())
      .run((b) => {
        Selector.self().slot(Slot.CONTENTS).replace(show);
        b.execute()
          .at(Selector.allPlayers().tag(CLOSER).sort(Sort.NEAREST).limit(1))
          .run((c) => void c.teleport(Selector.self(), Pos.here()));
        b.tag().remove(Selector.self(), GIVEN);
      });
    show.replace(AIR());
    ctx.tag().remove(Selector.allPlayers().tag(CLOSER), CLOSER);
  });
  // Broken while open: the item and its sockets spill together, so the dropped item lets go of what it stored.
  const spilled = g.createFunction("spilled_edit").build((ctx) => {
    const near = Selector.allEntities()
      .type(EntityType.ITEM)
      .distance(Range.atMost(1.5));
    ctx
      .execute()
      .as(near)
      .ifItems(Selector.self(), Slot.CONTENTS, accepts)
      .run((b) =>
        edit.unload(b, { who: Selector.self(), slot: Slot.CONTENTS }),
      );
  });

  return {
    run: (ctx) => {
      host.remember(ctx, path, changed);
      // An empty slot copies nothing, so it reads as unchanged; it's a change if something was there.
      ctx.if(show.lacks(ANY()), (c) => {
        changed.assign(held);
        c.entity(Selector.self()).remove(NbtPath("data.out"));
      });
      ctx.if(and(changed.equal(1), held.equal(1)), (c) => c.call(leave));
      ctx.if(and(changed.equal(1), show.has(accepts)), (c) => c.call(arrive));
      ctx.if(show.has(accepts), (c) => c.call(save));
    },
    close: (ctx) => {
      // Gone, not just closed: checked before the give back, which also empties the slot.
      ctx.if(
        and(
          Detect.notBlock(Pos.here(), Block("minecraft:barrel")),
          held.equal(1),
        ),
        (c) => c.call(spilled),
      );
      ctx.if(show.has(accepts), (c) => c.call(giveBack));
      ctx.if(held.equal(1), (c) => {
        clear();
        edit.onLeave?.(c, host);
      });
    },
  };
}
