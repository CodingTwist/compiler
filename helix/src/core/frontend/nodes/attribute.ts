import type { FunctionContext } from "../context";
import { currentContext } from "../context/ambient";
import type { Selector } from "./selector";
import type { Attribute } from "../../values/resource.generated";
import type { Id } from "../../values/id";
import {
  AttributeModifierValue,
  type AttributeModifier,
} from "../../values/attribute-modifier";

/** The explicit `ctx` if given, else the ambient one. */
function emitInto(ctx?: FunctionContext): FunctionContext {
  const target = ctx ?? (currentContext() as FunctionContext | undefined);
  if (!target)
    throw new Error(
      "attribute: no active function context - call it inside a build()/run()/if() callback, or pass ctx explicitly.",
    );
  return target;
}

const idOf = (m: AttributeModifier | Id): Id =>
  m instanceof AttributeModifierValue ? m.id : m;

/**
 * One entity's attribute, like a {@link Score} for attributes.
 *
 * Verbs emit into the ambient context; pass `ctx` to override.
 *
 *   attribute(Selector.self(), Attribute.MOVEMENT_SPEED)
 *     .apply(AttributeModifier.scale(Id("pack:slow"), 0.85));
 */
export class AttributeRef {
  constructor(
    public readonly target: Selector,
    public readonly attribute: Attribute,
  ) {}

  /** `attribute … get`: the current value as the command's result, times `scale`. */
  get(scale?: number, ctx?: FunctionContext): this {
    emitInto(ctx).attribute().get(this.target, this.attribute, scale);
    return this;
  }

  /** `attribute … base get`: the base value as the command's result, times `scale`. */
  getBase(scale?: number, ctx?: FunctionContext): this {
    emitInto(ctx).attribute().baseGet(this.target, this.attribute, scale);
    return this;
  }

  /** `attribute … base set`. */
  setBase(value: number, ctx?: FunctionContext): this {
    emitInto(ctx).attribute().baseSet(this.target, this.attribute, value);
    return this;
  }

  /** `attribute … base reset`: back to the entity type's default. */
  resetBase(ctx?: FunctionContext): this {
    emitInto(ctx).attribute().baseReset(this.target, this.attribute);
    return this;
  }

  /** `attribute … modifier add`. Fails in game if the id is already there; see {@link apply}. */
  add(mod: AttributeModifier, ctx?: FunctionContext): this {
    const b = emitInto(ctx).attribute();
    const { id, amount } = mod;
    if (mod.operation === "add_value")
      b.modifierAddAddValue(this.target, this.attribute, id, amount);
    else if (mod.operation === "add_multiplied_base")
      b.modifierAddAddMultipliedBase(this.target, this.attribute, id, amount);
    else b.modifierAddAddMultipliedTotal(this.target, this.attribute, id, amount);
    return this;
  }

  /**
   * Sets `mod`, replacing any modifier with the same id.
   *
   * Removes first, since `modifier add` fails when the id is already there.
   */
  apply(mod: AttributeModifier, ctx?: FunctionContext): this {
    return this.remove(mod, ctx).add(mod, ctx);
  }

  /** `attribute … modifier remove`. */
  remove(mod: AttributeModifier | Id, ctx?: FunctionContext): this {
    emitInto(ctx).attribute().modifierRemove(this.target, this.attribute, idOf(mod));
    return this;
  }

  /** `attribute … modifier value get`: the modifier's amount as the command's result, times `scale`. */
  getModifier(mod: AttributeModifier | Id, scale?: number, ctx?: FunctionContext): this {
    emitInto(ctx)
      .attribute()
      .modifierValueGet(this.target, this.attribute, idOf(mod), scale);
    return this;
  }
}

/** A handle on `target`'s `attribute`; see {@link AttributeRef}. */
export const attribute = (target: Selector, attr: Attribute): AttributeRef =>
  new AttributeRef(target, attr);
