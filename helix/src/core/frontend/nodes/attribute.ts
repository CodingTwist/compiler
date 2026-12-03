import type { FunctionContext } from "../context";
import { currentContext } from "../context/ambient";
import type { Selector } from "./selector/selector";
import type { Attribute } from "../../values/resource.generated";
import type { Id } from "../../values/id";
import {
  AttributeModifierValue,
  type AttributeModifier,
} from "../../values/attribute-modifier";

/** The explicit `ctx` if given, else the ambient one. */
function emitInto(asCaller?: FunctionContext): FunctionContext {
  const target = asCaller ?? (currentContext() as FunctionContext | undefined);
  if (!target)
    throw new Error(
      "attribute: no active function context - call it inside a build()/run()/if() callback, or pass ctx explicitly.",
    );
  return target;
}

const idOf = (modifier: AttributeModifier | Id): Id =>
  modifier instanceof AttributeModifierValue ? modifier.id : modifier;

/**
 * One entity's attribute, like a {@link Score} for attributes.
 *
 * Verbs emit into the ambient context; pass `ctx` to override.
 *
 *   Selector.self().attribute(Attribute.MOVEMENT_SPEED)
 *     .apply(AttributeModifier.scale(Id("pack:slow"), 0.85));
 */
export class AttributeRef {
  constructor(
    public readonly target: Selector,
    public readonly attribute: Attribute,
  ) {}

  /** `attribute ... get`: the current value as the command's result, times `scale`. */
  get(scale?: number, asCaller?: FunctionContext): this {
    emitInto(asCaller).attribute().get(this.target, this.attribute, scale);
    return this;
  }

  /** `attribute ... base get`: the base value as the command's result, times `scale`. */
  getBase(scale?: number, asCaller?: FunctionContext): this {
    emitInto(asCaller).attribute().baseGet(this.target, this.attribute, scale);
    return this;
  }

  /** `attribute ... base set`. */
  setBase(value: number, asCaller?: FunctionContext): this {
    emitInto(asCaller).attribute().baseSet(this.target, this.attribute, value);
    return this;
  }

  /** `attribute ... base reset`: back to the entity type's default. */
  resetBase(asCaller?: FunctionContext): this {
    emitInto(asCaller).attribute().baseReset(this.target, this.attribute);
    return this;
  }

  /** `attribute ... modifier add`. Fails in game if the id is already there; see {@link apply}. */
  add(mod: AttributeModifier, asCaller?: FunctionContext): this {
    const attribute = emitInto(asCaller).attribute();
    const { id, amount } = mod;
    if (mod.operation === "add_value")
      attribute.modifierAddAddValue(this.target, this.attribute, id, amount);
    else if (mod.operation === "add_multiplied_base")
      attribute.modifierAddAddMultipliedBase(this.target, this.attribute, id, amount);
    else
      attribute.modifierAddAddMultipliedTotal(this.target, this.attribute, id, amount);
    return this;
  }

  /**
   * Sets `mod`, replacing any modifier with the same id.
   *
   * Removes first, since `modifier add` fails when the id is already there.
   */
  apply(mod: AttributeModifier, asCaller?: FunctionContext): this {
    return this.remove(mod, asCaller).add(mod, asCaller);
  }

  /** `attribute ... modifier remove`. */
  remove(mod: AttributeModifier | Id, asCaller?: FunctionContext): this {
    emitInto(asCaller)
      .attribute()
      .modifierRemove(this.target, this.attribute, idOf(mod));
    return this;
  }

  /** `attribute ... modifier value get`: the modifier's amount as the command's result, times `scale`. */
  getModifier(
    mod: AttributeModifier | Id,
    scale?: number,
    asCaller?: FunctionContext,
  ): this {
    emitInto(asCaller)
      .attribute()
      .modifierValueGet(this.target, this.attribute, idOf(mod), scale);
    return this;
  }
}
