import type { FunctionContext } from "../context";
import type { Selector } from "./selector/selector";
import type { Id } from "../../values/id";
import { emitInto } from "./item-slot";

/**
 * The camera post effects on some players, like an {@link AttributeRef} for shaders.
 *
 * Verbs emit into the ambient context; pass `ctx` to override.
 *
 *   Selector.self().postEffects.set(Id("pack:roll"));
 */
export class PostEffectsRef {
  constructor(public readonly target: Selector) {}

  /** Shows only `effect`; clears first, since effects stack. */
  set(effect: Id, ctx?: FunctionContext): this {
    return this.clear(ctx).add(effect, ctx);
  }

  /** `posteffect add`: stacks `effect` on the ones already showing. */
  add(effect: Id, ctx?: FunctionContext): this {
    emitInto(ctx, "postEffects").posteffect().add(this.target, effect);
    return this;
  }

  /** `posteffect remove`. */
  remove(effect: Id, ctx?: FunctionContext): this {
    emitInto(ctx, "postEffects").posteffect().remove(this.target, effect);
    return this;
  }

  /** `posteffect clear`: removes every effect. */
  clear(ctx?: FunctionContext): this {
    emitInto(ctx, "postEffects").posteffect().clear(this.target);
    return this;
  }
}
