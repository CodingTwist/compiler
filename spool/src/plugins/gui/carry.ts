import {
  Block,
  ChestMinecart,
  EntityAnchor,
  EntityType,
  Item,
  Marker,
  NbtPath,
  Pos,
  Range,
  Relation,
  ScoreTarget,
  Selector,
  Slot,
  holdingPredicate,
} from "@helix-mc/helix";
import { Component } from "@helix-mc/helix";
import type { Datapack, FunctionContext, TellrawPart } from "@helix-mc/helix";
import { hideCarts, HIDDEN } from "../hidden_carts";
import { ownerObjective, sneakingPredicate } from "./carry-shared";
import { buildEdit } from "./carry-edit";
import { ejectVia } from "./eject";
import { cartHost, HOLDER } from "./host";
import type { GuiState } from "./context";
import type { Layout } from "./layout";
import type { CarryOptions } from "./types";

/** Marks a cart its player was seen holding the item for this tick. */
const HELD = "gui.held";
const NEW = "gui.new";
/** A cart minecart is 0.7 tall; this centres it on the eyes. */
const HALF_HEIGHT = 0.35;
/** How far apart two look points one block out may be and still count as one look. */
const SAME_LOOK = 0.001;

export interface CarryParts {
  readonly id: string;
  readonly title: TellrawPart[];
  readonly items: { slot: number; item: Item }[];
  readonly layout: Layout;
  readonly reconcile: (asCart: FunctionContext) => void;
  /** With `opts.edit`, the slot that shows the held item. */
  readonly showAt?: number;
}

/**
 * Makes `item` open a GUI anywhere: while a player holds it, a hidden chest minecart sits
 * around their eyes, so every right-click lands on it.
 *
 * The cart is hidden by `hidden_carts` (which blanks every minecart's body and its own display
 * block is cave air), so it needs the resource pack. The title is its team's prefix, since a named
 * cart shows a nametag to anyone looking at it.
 */
export function buildCarry(
  cartGroup: Datapack,
  shared: GuiState,
  parts: CarryParts,
  item: Item,
  opts: CarryOptions = {},
): Item {
  hideCarts(cartGroup);
  const owner = ownerObjective(cartGroup);
  const mine = owner.score(Selector.self());
  const me = owner.score(ScoreTarget("#me"));
  const found = owner.score(ScoreTarget("#found"));
  const next = owner.score(ScoreTarget("#next"));
  const sneak = owner.score(ScoreTarget("#sneak"));
  const cartTag = `gui.${parts.id}.cart`;
  const carts = () =>
    Selector.allEntities()
      .type(EntityType("minecraft:chest_minecart"))
      .tag(cartTag);

  const holders = Selector.allPlayers().predicate(
    holdingPredicate(cartGroup, item, { exact: true, slot: opts.slot }),
  );
  if (opts.tag) holders.tag(opts.tag);
  const edit =
    opts.edit && parts.showAt !== undefined
      ? buildEdit(
          cartGroup,
          shared,
          parts.id,
          parts.layout,
          parts.showAt,
          item,
          opts.slot === "offhand" ? Slot.OFFHAND : Slot.MAINHAND,
          opts.edit,
          parts.reconcile,
        )
      : undefined;

  // The marker keeps the player's look, so a sneak cart can tell its menu is still open.
  const keepLook = (asCart: FunctionContext) => {
    if (opts.sneak)
      asCart
        .execute()
        .on(Relation.PASSENGERS)
        .run(() => void Selector.self().rotation.set(Pos.rel(0, 0)));
  };

  // Run as the cart, already at the player's eyes and with their rotation.
  const carried = cartGroup.createFunction("carried").build((asCart) => {
    Selector.self().pos.set(Pos.here());
    keepLook(asCart);
    Selector.self().tags.add(HELD);
    found.set(1);
    if (edit) edit.sync.run();
    else parts.reconcile(asCart);
  });
  cartGroup.allowNbtRead(carried, "runs only while a player holds the GUI item");

  // Run as the cart while its menu may be open: leave it where the player opened it.
  const kept = cartGroup.createFunction("kept").build((asCart) => {
    Selector.self().tags.add(HELD);
    if (edit) edit.sync.run();
    else parts.reconcile(asCart);
  });
  cartGroup.allowNbtRead(kept, "runs only while a player holds the GUI item");

  // Run as a sneak cart at the player's eyes. Opening a menu makes the client stop sneaking but
  // freezes the player's look, so while the look the marker kept still matches, the cart stays put.
  const owned = cartGroup.createFunction("owned").build((asCart) => {
    asCart
      .execute()
      .ifScoreMatches(sneak, Range.exactly(1))
      .run((asCartSneaking) => asCartSneaking.returnRun(() => carried.run()));
    asCart
      .execute()
      .on(Relation.PASSENGERS)
      .positionedAs(Selector.self())
      .positioned(Pos.local(0, 0, 1))
      .rotatedAs(Selector.self())
      .positioned(Pos.local(0, 0, -1))
      .ifEntity(Selector.self().distance(Range.atMost(SAME_LOOK)))
      .on(Relation.VEHICLE)
      .at(Selector.self())
      .run(() => kept.run());
  });

  // No collisions, so the cart never pushes the player it sits in.
  const team = cartGroup.team(`gui.${parts.id}`, {
    collision: "never",
    prefix: Component(parts.title),
  });

  const spawn = cartGroup.createFunction("spawn").build((asPlayer) => {
    asPlayer.summon(
      ChestMinecart({
        tags: [cartTag, HIDDEN, HELD, NEW],
        team: team.name,
        noGravity: true,
        invulnerable: true,
        silent: true,
        // Not air: air is block id 0, which the client reads as "no custom block" and draws the chest.
        displayState: Block("minecraft:cave_air"),
        items: parts.items,
        passengers: [Marker({}).asPassenger()],
      }),
      Pos.here(),
    );
    asPlayer
      .execute()
      .as(carts().tag(NEW).limit(1))
      .run((asNewCart) => {
        mine.assign(me);
        keepLook(asNewCart);
        if (edit) edit.load.run();
        Selector.self().tags.remove(NEW);
      });
  });

  // Run as the player.
  const carry = cartGroup.createFunction("carry").build((asPlayer) => {
    // Not `store result`: 26.3's `scoreboard players add` doesn't promise to return the new score.
    asPlayer
      .execute()
      .unlessScoreMatches(mine, Range.atLeast(1))
      .run(() => {
        next.add(1);
        mine.assign(next);
      });
    me.assign(mine);
    found.set(0);
    Selector.self().tags.add(HOLDER);
    const eyes = () =>
      asPlayer
        .execute()
        .anchored(EntityAnchor.EYES)
        .positioned(Pos.local(0, 0, 0))
        .positioned(Pos.rel(0, -HALF_HEIGHT, 0));
    if (!opts.sneak) {
      eyes()
        .as(carts())
        .ifScore(mine, "=", me)
        .run(() => carried.run());
      eyes()
        .ifScoreMatches(found, Range.exactly(0))
        .run(() => spawn.run());
    } else {
      asPlayer
        .execute()
        .storeSuccessScore(sneak)
        .ifEntity(Selector.self().predicate(sneakingPredicate(cartGroup)))
        .done();
      eyes()
        .as(carts())
        .ifScore(mine, "=", me)
        .run(() => owned.run());
      eyes()
        .ifScoreMatches(found, Range.exactly(0))
        .ifScoreMatches(sneak, Range.exactly(1))
        .run(() => spawn.run());
    }
    Selector.self().tags.remove(HOLDER);
  });

  // Run as each cart, after every player had their turn: an unheld cart gives its sockets back.
  const eject = shared.ejector(cartHost);
  const sweep = cartGroup.createFunction("sweep").build((asCart) => {
    asCart
      .execute()
      .ifEntity(Selector.self().tag(HELD))
      .run((asCartHeld) => asCartHeld.returnRun(() => Selector.self().tags.remove(HELD)));
    // An editor's sockets live on the held item, so only items swapped in go back out.
    if (edit) edit.rescue(asCart);
    else
      for (const sock of parts.layout.sockets)
        ejectVia(
          asCart,
          eject,
          sock.at,
          cartHost.slot(Slot.container(sock.at)).has(Item.ANY),
        );
    Selector.self().data.remove(NbtPath("Items"));
    asCart
      .execute()
      .on(Relation.PASSENGERS)
      .run(() => Selector.self().kill());
    Selector.self().kill();
  });

  shared.tick.build((asServer) => {
    asServer
      .execute()
      .as(holders)
      .at(Selector.self())
      .run(() => carry.run());
    asServer
      .execute()
      .as(carts())
      .at(Selector.self())
      .run(() => sweep.run());
  });
  cartGroup.allow(
    "poll-trigger",
    shared.tick,
    "the cart has to follow its player every tick",
  );
  return item;
}
