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
import { TagsRef } from "../tags";
import { EffectsRef } from "../effects";
import { GamemodeRef } from "../gamemode";
import { AdvancementsRef } from "../advancements";
import { TeamRef } from "../team";
import { RecipesRef } from "../recipes";
import { XpRef } from "../xp";
import { VehicleRef } from "../vehicle";
import { HealthRef } from "../health";
import { NbtHolder } from "../nbt-holder";
import { single } from "../../../commands/base";
import type { RotationView, Vec3View } from "../data-view/vectors";
import { EntitySnapshot, SNAPSHOT_PATH } from "../data-view/snapshot";
import type { Storage } from "../../../values/storage";
import { Path } from "../../../values/paths";
import {
  TellrawNode,
  toTellrawText,
  type TellrawContent,
} from "../../../commands/tellraw";
import type { ItemSlot } from "../../../values/enums";
import type { Attribute } from "../../../values/resource.generated";
import type { Relation } from "../../../values/enums";
import type { Component } from "../../../values/component";
import type { Dialog, Time } from "../../../values";
import { emitInto } from "../item-slot";
import { emitPlaySound, type SoundOptions } from "../sound";
import type { SoundEvent } from "../../../values/sound";
import { TreeCommandNode } from "../../../ir/node";
import { Effect } from "../../../ir/line-info";
import { argPart, litPart } from "../../../commands/base";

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
      this.tagFilters,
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

  /** Whether this picks only the executor: `self` for `@s` (whatever its filters), else `world`. */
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

  /** These entities' scoreboard tags. See {@link TagsRef}. */
  get tags(): TagsRef {
    return new TagsRef(this);
  }

  /** These entities' status effects. See {@link EffectsRef}. */
  get effects(): EffectsRef {
    return new EffectsRef(this);
  }

  /** These players' game mode. See {@link GamemodeRef}. */
  get gamemode(): GamemodeRef {
    return new GamemodeRef(this);
  }

  /** These players' advancements. See {@link AdvancementsRef}. */
  get advancements(): AdvancementsRef {
    return new AdvancementsRef(this);
  }

  /** These entities' team. See {@link TeamRef}. */
  get team(): TeamRef {
    return new TeamRef(this);
  }

  /** These players' unlocked recipes. See {@link RecipesRef}. */
  get recipes(): RecipesRef {
    return new RecipesRef(this);
  }

  /** These players' experience. See {@link XpRef}. */
  get xp(): XpRef {
    return new XpRef(this);
  }

  /** What this entity rides. See {@link VehicleRef}. */
  get vehicle(): VehicleRef {
    return new VehicleRef(this);
  }

  /** This entity's health. See {@link HealthRef}. */
  get health(): HealthRef {
    return new HealthRef(this);
  }

  /** This entity's NBT, read and written with `data`. Throws unless the selector picks one entity. */
  get data(): NbtHolder {
    return single(this, "data").anyNbt;
  }

  /** The NBT holder without the one-entity check: teleports and rotates take many entities. */
  private get anyNbt(): NbtHolder {
    return new NbtHolder(undefined, { kind: "entity", locator: this });
  }

  /** This entity's position (`Pos`), in blocks. Move players with `set(Pos)`. */
  get pos(): Vec3View {
    return this.anyNbt.vec3(Path.Entity.Pos, "double");
  }

  /** This entity's velocity (`Motion`), in blocks per tick. Players' can be read but not written. */
  get motion(): Vec3View {
    return this.anyNbt.vec3(Path.Entity.Motion, "double");
  }

  /** This entity's facing (`Rotation`), in degrees. Turn players with `set(Pos)` or `face`. */
  get rotation(): RotationView {
    return this.anyNbt.rotation(Path.Entity.Rotation);
  }

  /**
   * Copies this entity's NBT to `into` with one read, for reading several values from it.
   * Every read of the entity itself saves all of its NBT again.
   *
   *   const body = marker.snapshot(dp.storage("spider/body"));
   *   vec.set(body.pos);
   *   yaw.set(body.rotation.yaw);
   */
  snapshot(into: Storage): EntitySnapshot {
    new NbtHolder(undefined, { kind: "storage", locator: into }).set(
      SNAPSHOT_PATH,
      this.data.at(),
    );
    return new EntitySnapshot(into);
  }

  /** `title actionbar`: shows `text` above these players' hotbar. */
  sendActionbar(text: Component, asCaller?: FunctionContext): void {
    this.buildPlayers("sendActionbar");
    emitInto(asCaller, "sendActionbar").title().actionbar(this, text);
  }

  /**
   * `title`: shows `title` (and `subtitle` under it) on these players' screens.
   *
   * `times` sets the fade in, stay and fade out first; it sticks for later titles until `title reset`.
   */
  sendTitle(
    title: Component,
    subtitle?: Component,
    times?: { fadeIn: Time; stay: Time; fadeOut: Time },
    asCaller?: FunctionContext,
  ): void {
    this.buildPlayers("sendTitle");
    const asAmbient = emitInto(asCaller, "sendTitle");
    if (times !== undefined)
      asAmbient.title().times(this, times.fadeIn, times.stay, times.fadeOut);
    // The subtitle only shows if it's set before the title.
    if (subtitle !== undefined) asAmbient.title().subtitle(this, subtitle);
    asAmbient.title().title(this, title);
  }

  /** `playsound`: plays `sound` to these players; options left out take their defaults. */
  playSound(
    sound: SoundEvent,
    options: SoundOptions,
    asCaller?: FunctionContext,
  ): void {
    emitPlaySound(emitInto(asCaller, "playSound"), sound, this, options);
  }

  /** `dialog show`: opens `dialog` for these players. */
  showDialog(dialog: Dialog, asCaller?: FunctionContext): void {
    this.buildPlayers("showDialog");
    emitInto(asCaller, "showDialog").dialog().show(this, dialog);
  }

  /** A separate copy with the same filters, since filter builders change a selector in place. */
  copy(): Selector {
    const copy = Object.assign(new Selector(this.base), this);
    copy.scores = new Map(this.scores);
    copy.tagFilters = [...this.tagFilters];
    copy.predicateIds = [...this.predicateIds];
    copy.notGamemodes = [...this.notGamemodes];
    copy.advancementMap = new Map(this.advancementMap);
    return copy;
  }

  /** `tellraw`: sends `text` to these players' chat. */
  sendMessage(text: TellrawContent, asCaller?: FunctionContext): void {
    emitInto(asCaller, "sendMessage").emit(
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

  /**
   * Runs `body` as and at each matched entity; `{ at: false }` runs it as them without moving.
   * A bare `@s` stays put unless `{ at: true }` asks for `at @s`.
   */
  forEach(
    body: (asCaller: FunctionContext) => void,
    opts: { at?: boolean } = {},
  ): void {
    const chain = this.asThis();
    const stay =
      opts.at === false || (opts.at === undefined && this.reach() === "self");
    (stay ? chain : chain.at(Selector.self())).run(body);
  }

  /**
   * Runs `body` as each entity `relation` of the matched ones, without moving; with `where`,
   * only those it matches as `@s`.
   */
  on(
    relation: Relation,
    body: (asCaller: FunctionContext) => void,
    where?: Selector,
  ): void {
    this.asThis().on(relation, where).run(body);
  }

  /** `kill`: kills the matched entities. Their riders are only dismounted; see {@link killWithPassengers}. */
  kill(asCaller?: FunctionContext): void {
    const node = new TreeCommandNode("kill", { effect: Effect.MOVES });
    node.parts = [litPart("kill"), argPart(this)];
    emitInto(asCaller, "kill").emit(node);
  }

  /** Kills the matched entities and everything riding them, since a killed vehicle only drops its passengers. */
  killWithPassengers(): void {
    this.asThis().run((asCaller) => {
      // `c.fn` is this body's own function, so this recurses down the stack of riders.
      asCaller
        .execute()
        .on("passengers")
        .run((asTarget) => asTarget.emit(asCaller.fn));
      asCaller.self.kill();
    });
  }

  /** `execute as <this>` in the ambient context, skipped for a bare `@s`; a filtered `@s[...]` keeps its `as`. */
  private asThis() {
    const chain = emitInto(undefined, "Selector").execute();
    return this.build().isBareSelf() ? chain : chain.as(this);
  }

  /** A body that runs `fn`'s commands as each matched entity, one `execute as` per command. */
  run(
    fn: (asCaller: FunctionContext) => void,
  ): (asCaller: FunctionContext) => void {
    return (asCaller: FunctionContext) => {
      // build a scratch function to capture the inner commands
      const inner = new FunctionNode(`__execute_as`);
      inner.root = asCaller.fn.root;
      const innerCtx = new FunctionContext(inner);
      runInContext(innerCtx, fn);

      // each inner node gets wrapped in execute as
      for (const node of inner.nodes) {
        asCaller.emit(new ExecuteAsNode(this.build(), node));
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
