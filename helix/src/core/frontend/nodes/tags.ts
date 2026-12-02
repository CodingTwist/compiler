import type { FunctionContext } from "../context";
import type { Detector } from "../detect";
import type { Selector } from "./selector/selector";
import { TreeCommandNode } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart } from "../../commands/base";
import { emitInto } from "./item-slot";

/**
 * The scoreboard tags on some entities.
 * Checks are detectors for `ctx.if`; changes emit into the ambient context.
 *
 *   ctx.if(not(ctx.self.tags.has("seen")), () => ctx.self.tags.add("seen"));
 */
export class TagsRef {
  constructor(readonly target: Selector) {}

  /** `tag add`. */
  add(name: string, ctx?: FunctionContext): this {
    emitInto(ctx, "tags").emit(tagNode(this.target, "add", name));
    return this;
  }

  /** `tag remove`. */
  remove(name: string, ctx?: FunctionContext): this {
    emitInto(ctx, "tags").emit(tagNode(this.target, "remove", name));
    return this;
  }

  /** Holds when any matched entity has `name`. */
  has(name: string): Detector {
    return (b) => void b.ifEntity(this.target.copy().tag(name));
  }
}

function tagNode(
  target: Selector,
  verb: "add" | "remove",
  name: string,
): TreeCommandNode {
  const node = new TreeCommandNode("tag", {
    effect: Effect.EDITS,
    local: true,
  });
  node.parts = [litPart("tag"), argPart(target), litPart(verb), argPart(name)];
  return node;
}
