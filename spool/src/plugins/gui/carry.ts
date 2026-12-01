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
  readonly reconcile: (ctx: FunctionContext) => void;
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
  g: Datapack,
  s: GuiState,
  p: CarryParts,
  item: Item,
  opts: CarryOptions = {},
): Item {
  hideCarts(g);
  const owner = ownerObjective(g);
  const mine = owner.score(Selector.self());
  const me = owner.score(ScoreTarget("#me"));
  const found = owner.score(ScoreTarget("#found"));
  const next = owner.score(ScoreTarget("#next"));
  const sneak = owner.score(ScoreTarget("#sneak"));
  const cartTag = `gui.${p.id}.cart`;
  const carts = () =>
    Selector.allEntities()
      .type(EntityType("minecraft:chest_minecart"))
      .tag(cartTag);

  const holders = Selector.allPlayers().predicate(
    holdingPredicate(g, item, { exact: true, slot: opts.slot }),
  );
  if (opts.tag) holders.tag(opts.tag);
  const edit =
    opts.edit && p.showAt !== undefined
      ? buildEdit(
          g,
          s,
          p.id,
          p.layout,
          p.showAt,
          item,
          opts.slot === "offhand" ? Slot.OFFHAND : Slot.MAINHAND,
          opts.edit,
          p.reconcile,
        )
      : undefined;

  // The marker keeps the player's look, so a sneak cart can tell its menu is still open.
  const keepLook = (ctx: FunctionContext) => {
    if (opts.sneak)
      ctx
        .execute()
        .on(Relation.PASSENGERS)
        .run((b) => void b.rotate(Selector.self(), Pos.rel(0, 0)));
  };

  // Run as the cart, already at the player's eyes and with their rotation.
  const carried = g.createFunction("carried").build((ctx) => {
    ctx.teleport(Selector.self(), Pos.here());
    keepLook(ctx);
    ctx.tag().add(Selector.self(), HELD);
    found.set(1);
    if (edit) ctx.call(edit.sync);
    else p.reconcile(ctx);
  });
  g.allowNbtRead(carried, "runs only while a player holds the GUI item");

  // Run as the cart while its menu may be open: leave it where the player opened it.
  const kept = g.createFunction("kept").build((ctx) => {
    ctx.tag().add(Selector.self(), HELD);
    if (edit) ctx.call(edit.sync);
    else p.reconcile(ctx);
  });
  g.allowNbtRead(kept, "runs only while a player holds the GUI item");

  // Run as a sneak cart at the player's eyes. Opening a menu makes the client stop sneaking but
  // freezes the player's look, so while the look the marker kept still matches, the cart stays put.
  const owned = g.createFunction("owned").build((ctx) => {
    ctx
      .execute()
      .ifScoreMatches(sneak, Range.exactly(1))
      .run((b) => b.returnRun((r) => r.call(carried)));
    ctx
      .execute()
      .on(Relation.PASSENGERS)
      .positionedAs(Selector.self())
      .positioned(Pos.local(0, 0, 1))
      .rotatedAs(Selector.self())
      .positioned(Pos.local(0, 0, -1))
      .ifEntity(Selector.self().distance(Range.atMost(SAME_LOOK)))
      .on(Relation.VEHICLE)
      .at(Selector.self())
      .run((b) => b.call(kept));
  });

  // No collisions, so the cart never pushes the player it sits in.
  const team = `gui.${p.id}`;
  g.createFunction("team", "load").build((ctx) => {
    ctx.team().add(team);
    ctx.team().modifyCollisionRuleNever(team);
    ctx.team().modifyPrefix(team, Component(p.title));
  });

  const spawn = g.createFunction("spawn").build((ctx) => {
    ctx.summon(
      ChestMinecart({
        tags: [cartTag, HIDDEN, HELD, NEW],
        team,
        noGravity: true,
        invulnerable: true,
        silent: true,
        // Not air: air is block id 0, which the client reads as "no custom block" and draws the chest.
        displayState: Block("minecraft:cave_air"),
        items: p.items,
        passengers: [Marker({}).asPassenger()],
      }),
      Pos.here(),
    );
    ctx
      .execute()
      .as(carts().tag(NEW).limit(1))
      .run((b) => {
        mine.assign(me);
        keepLook(b);
        if (edit) b.call(edit.load);
        b.tag().remove(Selector.self(), NEW);
      });
  });

  // Run as the player.
  const carry = g.createFunction("carry").build((ctx) => {
    // Not `store result`: 26.3's `scoreboard players add` doesn't promise to return the new score.
    ctx
      .execute()
      .unlessScoreMatches(mine, Range.atLeast(1))
      .run((b) => {
        next.add(1);
        mine.assign(next);
      });
    me.assign(mine);
    found.set(0);
    ctx.tag().add(Selector.self(), HOLDER);
    const eyes = () =>
      ctx
        .execute()
        .anchored(EntityAnchor.EYES)
        .positioned(Pos.local(0, 0, 0))
        .positioned(Pos.rel(0, -HALF_HEIGHT, 0));
    if (!opts.sneak) {
      eyes()
        .as(carts())
        .ifScore(mine, "=", me)
        .run((b) => b.call(carried));
      eyes()
        .ifScoreMatches(found, Range.exactly(0))
        .run((b) => b.call(spawn));
    } else {
      ctx
        .execute()
        .storeSuccessScore(sneak)
        .ifEntity(Selector.self().predicate(sneakingPredicate(g)))
        .done();
      eyes()
        .as(carts())
        .ifScore(mine, "=", me)
        .run((b) => b.call(owned));
      eyes()
        .ifScoreMatches(found, Range.exactly(0))
        .ifScoreMatches(sneak, Range.exactly(1))
        .run((b) => b.call(spawn));
    }
    ctx.tag().remove(Selector.self(), HOLDER);
  });

  // Run as each cart, after every player had their turn: an unheld cart gives its sockets back.
  const eject = s.ejector(cartHost);
  const sweep = g.createFunction("sweep").build((ctx) => {
    ctx
      .execute()
      .ifEntity(Selector.self().tag(HELD))
      .run((b) => b.returnRun((r) => r.tag().remove(Selector.self(), HELD)));
    // An editor's sockets live on the held item, so only items swapped in go back out.
    if (edit) edit.rescue(ctx);
    else
      for (const sock of p.layout.sockets)
        ejectVia(
          ctx,
          eject,
          sock.at,
          cartHost.slot(Slot.container(sock.at)).has(Item.ANY),
        );
    ctx.entity(Selector.self()).remove(NbtPath("Items"));
    ctx
      .execute()
      .on(Relation.PASSENGERS)
      .run((b) => b.kill(Selector.self()));
    ctx.kill(Selector.self());
  });

  s.tick.build((ctx) => {
    ctx
      .execute()
      .as(holders)
      .at(Selector.self())
      .run((b) => b.call(carry));
    ctx
      .execute()
      .as(carts())
      .at(Selector.self())
      .run((b) => b.call(sweep));
  });
  g.allow(
    "poll-trigger",
    s.tick,
    "the cart has to follow its player every tick",
  );
  return item;
}
