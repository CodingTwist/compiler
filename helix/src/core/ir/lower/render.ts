// Renders any command argument for a version, lowering input-only values.
import type { VersionProfile } from "../../../versions/profile";
import type { CodegenContext } from "../commandhandler";
import { ItemPredicateArg, ItemStackNbt, ItemValue } from "../../values/item";
import { setArgRenderer, setContextChecker } from "../command-builder/tokens";
import {
  ArgInput,
  isCommandValue,
  LoweredValue,
} from "../../values/value";
import { BlockValue } from "../../values/block";
import { SlottedStack } from "../../values/block-entity-nbt";
import { blockString } from "./block";
import { toSnbt } from "./nbt/snbt";
import { lowerNbt } from "./nbt/values";
import { itemPredicateArg, itemStack, toStackNbt } from "./item/forms";
import { ParticleOptionsValue } from "../../values/particle";
import { particleString } from "./particle";
import { ProviderBase } from "../../values/context-provider/types";
import { providerJson, providerText } from "./provider";
import { SelectorSource } from "../../commands/selector";
import { renderSelector } from "./selector";
import { ScoreTargetValue } from "../../values/score_target";
import { ComponentValue } from "../../values/component";
import { componentString } from "./text-json";
import { InlineItemModifier } from "../../values/item-modifier";
import { inlineItemModifier, itemModifierJson } from "./loot";
import { checkLootContext } from "./loot-context";

/** `x` as one command token for `v`. */
export function renderValue(
  x: ArgInput,
  v: VersionProfile,
  ctx?: CodegenContext,
): string {
  if (x instanceof SelectorSource) return renderSelector(x.build(), v);
  if (x instanceof ScoreTargetValue)
    return typeof x.target === "string" ? x.target : renderValue(x.target, v);
  if (x instanceof ComponentValue) return componentString(x, ctx);
  if (x instanceof InlineItemModifier) return inlineItemModifier(x.modifier, v);
  if (x instanceof ItemValue) return itemStack(x, v);
  if (x instanceof ItemStackNbt) return toStackNbt(x.item.s, v, x.match);
  if (x instanceof ItemPredicateArg) return itemPredicateArg(x.item, v);
  if (x instanceof BlockValue) return blockString(x, v);
  if (x instanceof SlottedStack) return slottedStack(x, v);
  const nbt = x instanceof LoweredValue ? lowerNbt(x, v) : undefined;
  if (nbt !== undefined) return toSnbt(nbt, v);
  if (x instanceof ProviderBase) return providerText(x, v);
  if (x instanceof ParticleOptionsValue) return particleString(x, v);
  if (isCommandValue(x)) return x.render();
  return String(x);
}

setArgRenderer(renderValue);

// Inline providers and item modifiers are the loot values helix renders into commands.
setContextChecker((input, context, v) => {
  const json =
    input instanceof ProviderBase
      ? providerJson(input, v)
      : input instanceof InlineItemModifier
        ? itemModifierJson(input.modifier, v)
        : undefined;
  if (json !== undefined) checkLootContext(json, context, v);
});

/** An item stack with its `Slot` key spliced in ahead of the stack's own keys. */
function slottedStack({ entry }: SlottedStack, v: VersionProfile): string {
  const stack = toStackNbt(entry.item.s, v); // "{id:...,count:...}" or "{id:...,tag:{...}}"
  return entry.slot === undefined
    ? stack
    : `{Slot:${entry.slot}b,${stack.slice(1)}`;
}
