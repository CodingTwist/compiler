import { Block, BlockState, EntityType, Minecart, Selector } from "helix";
import type { Datapack, FunctionRef, ModelRef } from "helix";
import { cartModel } from "./model";

/** Marks a cart whose display block is already set. */
const DRAWN = "hidden_carts.drawn";

/** Each cart type: its jigsaw orientation, default `DisplayOffset`, and usual display block. */
const CARTS = [
  { type: "minecraft:minecart", at: "north_up", offset: 6 },
  { type: "minecraft:chest_minecart", at: "south_up", offset: 8, chest: true },
  { type: "minecraft:furnace_minecart", at: "east_up", offset: 6, block: "minecraft:block/furnace" },
  { type: "minecraft:hopper_minecart", at: "west_up", offset: 1, block: "minecraft:block/hopper" },
  { type: "minecraft:tnt_minecart", at: "up_north", offset: 6, block: "minecraft:block/tnt" },
  { type: "minecraft:spawner_minecart", at: "up_south", offset: 6, block: "minecraft:block/spawner" },
  { type: "minecraft:command_block_minecart", at: "up_east", offset: 6, block: "minecraft:block/command_block" },
] as const;

/** The jigsaw orientations left as vanilla draws them. */
const VANILLA_JIGSAW = [
  { at: "down_east", x: 90, y: 90 },
  { at: "down_north", x: 90 },
  { at: "down_south", x: 90, y: 180 },
  { at: "down_west", x: 90, y: 270 },
  { at: "up_west", x: 270, y: 90 },
];

/**
 * Registers the cart models and the jigsaw blockstate that shows them, and a tick function that
 * gives each new cart its jigsaw state. Carts tagged `hidden` are left alone.
 */
export function redrawCarts(dp: Datapack, hidden: string): FunctionRef {
  const state = new BlockState();
  const models = new Map<string, ModelRef>();
  for (const c of CARTS) {
    const name = `minecart_${c.offset}${"chest" in c ? "_chest" : ""}`;
    if (!models.has(name)) models.set(name, dp.blockModel(name, cartModel(dp.name, c.offset, "chest" in c)));
    const body = models.get(name)!;
    const when = { orientation: c.at };
    state.part({ when, apply: { model: body.render() } });
    if ("block" in c) state.part({ when, apply: { model: c.block } });
  }
  for (const { at, ...turn } of VANILLA_JIGSAW)
    state.part({ when: { orientation: at }, apply: { model: "minecraft:block/jigsaw", ...turn } });
  dp.blockState("jigsaw", state);

  // One scan for every cart type each tick; the type is only checked on a new cart.
  const carts = dp.entityTypeTag("carts", CARTS.map((c) => EntityType(c.type)));
  const draw = dp.createFunction("draw").build((ctx) => {
    for (const c of CARTS)
      ctx
        .execute()
        .ifEntity(Selector.self().type(EntityType(c.type)))
        .run((b) => b.entity(Selector.self()).mergeAll(Minecart({ displayState: Block("minecraft:jigsaw").state({ orientation: c.at }) })));
    ctx.tag().add(Selector.self(), DRAWN);
  });
  const fresh = Selector.allEntities().type(carts).notTag(DRAWN).notTag(hidden);
  return dp.createFunction("tick", "tick").build((ctx) => ctx.execute().as(fresh).run((b) => b.call(draw)));
}
