import {
  Block,
  BLOCK_TAGS,
  BlockState,
  EntityType,
  Minecart,
  Range,
  Selector,
  Trigger,
} from "@helix-mc/helix";
import type { Datapack, FunctionRef, ModelRef } from "@helix-mc/helix";
import { cartModel } from "./model";

/** Marks a cart whose display block is already set. */
const DRAWN = "hidden_carts.drawn";

/** Each cart type: its jigsaw orientation, default `DisplayOffset`, and usual display block. */
const CARTS = [
  { type: "minecraft:minecart", at: "north_up", offset: 6 },
  { type: "minecraft:chest_minecart", at: "south_up", offset: 8, chest: true },
  {
    type: "minecraft:furnace_minecart",
    at: "east_up",
    offset: 6,
    block: "minecraft:block/furnace",
  },
  {
    type: "minecraft:hopper_minecart",
    at: "west_up",
    offset: 1,
    block: "minecraft:block/hopper",
  },
  {
    type: "minecraft:tnt_minecart",
    at: "up_north",
    offset: 6,
    block: "minecraft:block/tnt",
  },
  {
    type: "minecraft:spawner_minecart",
    at: "up_south",
    offset: 6,
    block: "minecraft:block/spawner",
  },
  {
    type: "minecraft:command_block_minecart",
    at: "up_east",
    offset: 6,
    block: "minecraft:block/command_block",
  },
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
 * Registers the cart models and the jigsaw blockstate that shows them, and gives each new cart its
 * jigsaw state. Carts tagged `hidden` are left alone.
 *
 * A cart a player places is drawn at once. Others (dispensers, mineshafts, `/summon`) wait for a
 * once-a-second scan, since a scan of every entity costs about 70 us.
 */
export function redrawCarts(dp: Datapack, hidden: string): FunctionRef {
  const state = new BlockState();
  const models = new Map<string, ModelRef>();
  for (const cart of CARTS) {
    const name = `minecart_${cart.offset}${"chest" in cart ? "_chest" : ""}`;
    if (!models.has(name))
      models.set(
        name,
        dp.blockModel(name, cartModel(dp.name, cart.offset, "chest" in cart)),
      );
    const body = models.get(name)!;
    const when = { orientation: cart.at };
    state.part({ when, apply: { model: body.render() } });
    if ("block" in cart) state.part({ when, apply: { model: cart.block } });
  }
  for (const { at, ...turn } of VANILLA_JIGSAW)
    state.part({
      when: { orientation: at },
      apply: { model: "minecraft:block/jigsaw", ...turn },
    });
  dp.blockState("jigsaw", state);

  // One scan for every cart type; the type is only checked on a new cart.
  const carts = dp.entityTypeTag(
    "carts",
    CARTS.map((cart) => EntityType(cart.type)),
  );
  const draw = dp.createFunction("draw").build((asCart) => {
    for (const cart of CARTS)
      asCart
        .execute()
        .ifEntity(Selector.self().type(EntityType(cart.type)))
        .run(() =>
          Selector.self().data.mergeAll(
            Minecart({
              displayState: Block("minecraft:jigsaw").state({
                orientation: cart.at,
              }),
            }),
          ),
        );
    Selector.self().tags.add(DRAWN);
  });
  const fresh = () =>
    Selector.allEntities().type(carts).notTag(DRAWN).notTag(hidden);
  dp.event(
    "placed",
    Trigger.itemUsedOnBlock({ block: Block.tag(BLOCK_TAGS.RAILS) }),
    (asPlayer) =>
      asPlayer
        .execute()
        .at(Selector.self())
        .as(fresh().distance(Range.atMost(8)))
        .run(() => draw.run()),
  );
  // ponytail: up to a second invisible for unplaced carts; a faster period if that shows.
  return dp.createFunction("tick", "tick").build((asServer) =>
    asServer.if(dp.timing.phaseGate(dp, 20), (cart) =>
      cart
        .execute()
        .as(fresh())
        .run(() => draw.run()),
    ),
  );
}
