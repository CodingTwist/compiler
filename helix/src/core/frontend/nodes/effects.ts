import type { FunctionContext } from "../context";
import type { Selector } from "./selector/selector";
import type { Detector } from "../detect";
import { Predicate } from "../../values/predicate";
import { SelectorBase } from "../../commands/selector";
import type { MobEffect } from "../../values";
import { TreeCommandNode, type CommandPart } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart } from "../../commands/base";
import { emitInto } from "./item-slot";

/**
 * The status effects on some entities. Verbs emit into the ambient context; pass `ctx` to override.
 *
 *   ctx.self.effects.give(MobEffect.SPEED, 5, 1, true);
 */
export class EffectsRef {
  constructor(readonly target: Selector) {}

  /** `effect give`: `seconds` defaults to the game's 30. */
  give(
    effect: MobEffect,
    seconds?: number,
    amplifier?: number,
    hideParticles?: boolean,
    ctx?: FunctionContext,
  ): this {
    const parts = this.giveParts(effect);
    for (const p of [seconds, amplifier, hideParticles]) {
      if (p === undefined) break;
      parts.push(argPart(p));
    }
    return this.emit(parts, ctx);
  }

  /** `effect give ... infinite`. */
  giveInfinite(
    effect: MobEffect,
    amplifier?: number,
    hideParticles?: boolean,
    ctx?: FunctionContext,
  ): this {
    const parts = [...this.giveParts(effect), litPart("infinite")];
    for (const p of [amplifier, hideParticles]) {
      if (p === undefined) break;
      parts.push(argPart(p));
    }
    return this.emit(parts, ctx);
  }

  /** `effect clear`: removes `effect`, or every effect. */
  clear(effect?: MobEffect, ctx?: FunctionContext): this {
    const parts = [litPart("effect"), litPart("clear"), argPart(this.target)];
    if (effect !== undefined) parts.push(argPart(effect));
    return this.emit(parts, ctx);
  }

  /**
   * Holds when the executor has `effect`. 1.20.5+, as an inline predicate.
   * Only `@s` works: a predicate checks the executor, not the selector's matches.
   */
  has(effect: MobEffect): Detector {
    if (this.target.build().base !== SelectorBase.SELF)
      throw new Error("effects.has only checks @s; run it `as` the entity");
    const copy = this.target.copy();
    return (b) => {
      if (!copy.build().isBareSelf()) b.ifEntity(copy);
      b.ifPredicate(Predicate.entity({ effects: [{ effect }] }));
    };
  }

  private giveParts(effect: MobEffect): CommandPart[] {
    return [
      litPart("effect"),
      litPart("give"),
      argPart(this.target),
      argPart(effect),
    ];
  }

  private emit(parts: CommandPart[], ctx?: FunctionContext): this {
    // MOVES: instant damage or harming can kill.
    const node = new TreeCommandNode("effect", { effect: Effect.MOVES });
    node.parts = parts;
    emitInto(ctx, "effects").emit(node);
    return this;
  }
}
