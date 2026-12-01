// HAND-REFINED (in gen-commands.mjs's HAND_REFINED so it survives a regen): generated shape
// plus the raw-NBT warning.
import { CommandPart, TreeCommandNode } from "../ir/node";
import { Effect } from "../ir/line-info";
import { FunctionContext } from "../frontend/context";
import { CommandBuilder, litPart, argPart } from "./base";
import {
  EntityNbtValue,
  EntityType,
  type IdentifiedEntityNbt,
  Nbt,
  Pos,
  warnRawEntityNbt,
} from "../values";

/** `summon` */
export class SummonBuilder extends CommandBuilder<TreeCommandNode> {}

declare module "../frontend/context" {
  interface FunctionContext {
    /** Summons an entity at `pos` (default `~ ~ ~`), with optional NBT. */
    summon(entity: EntityType, pos?: Pos, nbt?: Nbt): SummonBuilder;
    /** Summons an entity from its typed NBT, e.g. `ctx.summon(Villager({ level: 2 }), pos)`. */
    summon(nbt: IdentifiedEntityNbt, pos?: Pos): SummonBuilder;
    /**
     * Summons an entity and runs `body` as it, at `pos`: `execute summon`, so nothing has to
     * find it again by tag.
     *
     * `@s` in `body` is the new entity, so copy the caller's scores into a `ctx.let` first. The
     * NBT is merged on after it spawns, so `passengers` can't be set this way.
     */
    summon(
      entity: EntityType,
      pos: Pos | undefined,
      nbt: Nbt | undefined,
      body: (ctx: FunctionContext) => void,
    ): void;
    summon(
      nbt: IdentifiedEntityNbt,
      pos: Pos | undefined,
      body: (ctx: FunctionContext) => void,
    ): void;
  }
}

FunctionContext.prototype.summon = function (
  this: FunctionContext,
  entity: EntityType | IdentifiedEntityNbt,
  pos?: Pos,
  nbt?: Nbt | ((ctx: FunctionContext) => void),
  body?: (ctx: FunctionContext) => void,
): any {
  // `any`: the overloads above give each form its own return type.
  // The one-argument form: the concept carries the id, so shift it into place.
  if (entity instanceof EntityNbtValue) {
    if (typeof nbt === "function") body = nbt;
    [entity, nbt, pos] = [EntityType(entity.entity), entity, pos];
  }
  if (typeof nbt === "function")
    throw new Error("ctx.summon: pass the NBT (or undefined) before the body");
  if (body) return summonWith(this, entity, pos, nbt, body);
  const node = new TreeCommandNode("summon", { effect: Effect.EDITS });
  this.emit(node);
  const parts: CommandPart[] = [litPart("summon"), argPart(entity)];
  // Brigadier can't skip an optional argument, so NBT without a position fails to parse.
  // Default to `~ ~ ~`.
  if (pos !== undefined) parts.push(argPart(pos));
  else if (nbt !== undefined) parts.push(argPart(Pos.here()));
  if (nbt !== undefined) {
    warnRawEntityNbt(nbt, entity.render());
    parts.push(argPart(nbt));
  }
  node.parts = parts;
  return new SummonBuilder(node);
};

function summonWith(
  ctx: FunctionContext,
  type: EntityType,
  pos: Pos | undefined,
  nbt: Nbt | undefined,
  body: (ctx: FunctionContext) => void,
): void {
  if (nbt instanceof EntityNbtValue && nbt.fields.passengers !== undefined)
    throw new Error(
      "ctx.summon: passengers only apply at spawn, so they can't go with a body",
    );
  if (nbt) warnRawEntityNbt(nbt, type.render());
  const chain = ctx.execute();
  if (pos) chain.positioned(pos);
  chain.summon(type).run((c) => {
    if (nbt) c.entity(c.self).mergeAll(nbt);
    body(c);
  });
}
