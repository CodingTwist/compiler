// `Selector`: the typed entity selector (`@a`, `@e[type=...,tag=...]`); the IR renders it.
import { FunctionNode } from "../../../ir/node";
import { ExecuteAsNode } from "../../../commands/execute_as";
import { SelectorBase, SelectorNode } from "../../../commands/selector";
import { renderSelector } from "../../../ir/lower/selector";
import { FunctionContext } from "../../context";
import { runInContext } from "../../context/ambient";
import { SelectorFilters } from "./filters";
import { ItemSlotRef } from "../item-slot";
import { AttributeRef } from "../attribute";
import { PostEffectsRef } from "../post-effects";
import { InventoryRef } from "../inventory";
import {
  TellrawNode,
  toTellrawText,
  type TellrawContent,
} from "../../../commands/tellraw";
import type { ItemSlot } from "../../../values/enums";
import type { Attribute } from "../../../values/resource.generated";
import type { Relation } from "../../../values/enums";
import { emitInto } from "../item-slot";

/**
 * A typed entity selector, e.g. `Selector.allEntities().type(EntityType.ZOMBIE).tag("boss")`.
 * Builders change it in place, so don't reuse one local across clauses.
 */
export class Selector extends SelectorFilters {
  /** Every player (`@a`). */
  static allPlayers(): Selector {
    return new Selector(SelectorBase.ALL_PLAYERS);
  }
  /** Every entity (`@e`). Add `.type(...)` so the game doesn't scan them all. */
  static allEntities(): Selector {
    return new Selector(SelectorBase.ALL_ENTITIES);
  }
  /** The nearest player (`@p`). */
  static nearest(): Selector {
    return new Selector(SelectorBase.NEAREST_PLAYER);
  }
  /** A random player (`@r`). */
  static random(): Selector {
    return new Selector(SelectorBase.RANDOM_PLAYER);
  }
  /** The entity running the command (`@s`). */
  static self(): Selector {
    return new Selector(SelectorBase.SELF);
  }
  /** A selector that is a bare entity UUID or player name (its own base form). */
  static uuid(id: string): Selector {
    return new Selector(id);
  }

  /** @internal */
  build(): SelectorNode {
    return new SelectorNode(
      this.base,
      this.scores,
      this.tags,
      this.limitValue,
      this.sortValue,
      this.teamValue,
      this.nameValue,
      this.volumeBox,
      this.distanceRange,
      this.nbtValue,
      this.predicateIds,
      this.xRotationRange,
      this.yRotationRange,
      this.gamemodeValue,
      this.entityTypeValue,
      this.yBandValue,
      this.notGamemodes,
      this.originValue,
      this.advancementMap,
    );
  }

  /** The selector as text, so it can be passed to any command method. */
  toString(): string {
    return renderSelector(this.build());
  }

  /**
   * `self` for `@s`, whatever its filters, since it can only pick the executor.
   * @internal
   */
  reach(): "self" | "world" {
    return this.base === SelectorBase.SELF ? "self" : "world";
  }

  /** One item slot on this entity. See {@link ItemSlotRef}. */
  slot(slot: ItemSlot): ItemSlotRef {
    return new ItemSlotRef(this, slot);
  }

  /** This entity's `attr` attribute. See {@link AttributeRef}. */
  attribute(attr: Attribute): AttributeRef {
    return new AttributeRef(this, attr);
  }

  /** These players' camera post effects. See {@link PostEffectsRef}. */
  get postEffects(): PostEffectsRef {
    return new PostEffectsRef(this);
  }

  /** These players' inventories. See {@link InventoryRef}. */
  get inventory(): InventoryRef {
    return new InventoryRef(this);
  }

  /** `tellraw`: sends `text` to these players' chat. */
  sendMessage(text: TellrawContent, ctx?: FunctionContext): void {
    emitInto(ctx, "sendMessage").emit(
      new TellrawNode(this.buildPlayers("sendMessage"), toTellrawText(text)),
    );
  }

  /**
   * The selector as a node, refused unless only players can match.
   * @internal For players-only arguments (`give`, `clear`, `tellraw`), which stop the function loading otherwise.
   */
  buildPlayers(verb: string): SelectorNode {
    const node = this.build();
    if (!node.picksOnlyPlayers())
      throw new Error(
        `${verb}: only players can be targeted, so the selector needs type(EntityType.PLAYER) or a player base (@a, @p, @r, @s)`,
      );
    return node;
  }

  /** Runs `body` as and at each matched entity. */
  forEach(body: (ctx: FunctionContext) => void): void {
    const chain = this.asThis();
    (this.reach() === "self" ? chain : chain.at(Selector.self())).run(body);
  }

  /** Runs `body` as each entity `relation` of the matched ones, without moving. */
  on(relation: Relation, body: (ctx: FunctionContext) => void): void {
    this.asThis().on(relation).run(body);
  }

  /** Kills the matched entities and everything riding them, since a killed vehicle only drops its passengers. */
  killWithPassengers(): void {
    this.asThis().run((c) => {
      // `c.fn` is this body's own function, so this recurses down the stack of riders.
      c.execute()
        .on("passengers")
        .run((b) => b.emit(c.fn));
      c.kill(c.self);
    });
  }

  /** `execute as <this>` in the ambient context, skipped for `@s`. */
  private asThis() {
    const chain = emitInto(undefined, "Selector").execute();
    return this.reach() === "self" ? chain : chain.as(this);
  }

  /** A body that runs `fn`'s commands as each matched entity, one `execute as` per command. */
  run(fn: (ctx: FunctionContext) => void): (ctx: FunctionContext) => void {
    return (ctx: FunctionContext) => {
      // build a scratch function to capture the inner commands
      const inner = new FunctionNode(`__execute_as`);
      inner.root = ctx.fn.root;
      const innerCtx = new FunctionContext(inner);
      runInContext(innerCtx, fn);

      // each inner node gets wrapped in execute as
      for (const node of inner.nodes) {
        ctx.emit(new ExecuteAsNode(this.build(), node));
      }
    };
  }
}

declare module "../../context" {
  interface FunctionContext {
    /** The executor, `@s`. A fresh selector each read, since selectors change in place. */
    readonly self: Selector;
  }
}

Object.defineProperty(FunctionContext.prototype, "self", {
  get: () => Selector.self(),
});
