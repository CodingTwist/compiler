// Renders any command argument for a version, lowering input-only values.
import type { VersionProfile } from "../../../versions/profile";
import type { CodegenContext } from "../commandhandler";
import { ItemPredicateArg, ItemStackNbt, ItemValue } from "../../values/item";
import { setArgRenderer, setContextChecker } from "../command-builder/tokens";
import { ArgInput, isCommandValue, LoweredValue } from "../../values/value";
import { BlockValue } from "../../values/block";
import { SlottedStack } from "../../values/block-entity-nbt";
import { blockString } from "./block";
import { toSnbt } from "./nbt/snbt";
import { lowerNbt } from "./nbt/values";
import { renderPath } from "./nbt/fields";
import { NbtPathValue } from "../../values/nbt";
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
  version: VersionProfile,
  codegen?: CodegenContext,
): string {
  if (x instanceof SelectorSource) return renderSelector(x.build(), version);
  if (x instanceof ScoreTargetValue)
    return typeof x.target === "string" ? x.target : renderValue(x.target, version);
  if (x instanceof ComponentValue) return componentString(x, codegen);
  if (x instanceof InlineItemModifier) return inlineItemModifier(x.modifier, version);
  if (x instanceof ItemValue) return itemStack(x, version);
  if (x instanceof ItemStackNbt) return toStackNbt(x.item.state, version, x.match);
  if (x instanceof ItemPredicateArg) return itemPredicateArg(x.item, version);
  if (x instanceof BlockValue) return blockString(x, version);
  if (x instanceof SlottedStack) return slottedStack(x, version);
  if (x instanceof NbtPathValue) return renderPath(x, version);
  const nbt = x instanceof LoweredValue ? lowerNbt(x, version) : undefined;
  if (nbt !== undefined) return toSnbt(nbt, version);
  if (x instanceof ProviderBase) return providerText(x, version);
  if (x instanceof ParticleOptionsValue) return particleString(x, version);
  if (isCommandValue(x)) return x.render();
  return String(x);
}

setArgRenderer(renderValue);

// Inline providers and item modifiers are the loot values helix renders into commands.
setContextChecker((input, context, version) => {
  const json =
    input instanceof ProviderBase
      ? providerJson(input, version)
      : input instanceof InlineItemModifier
        ? itemModifierJson(input.modifier, version)
        : undefined;
  if (json !== undefined) checkLootContext(json, context, version);
});

/** An item stack with its `Slot` key spliced in ahead of the stack's own keys. */
function slottedStack({ entry }: SlottedStack, version: VersionProfile): string {
  const stack = toStackNbt(entry.item.state, version); // "{id:...,count:...}" or "{id:...,tag:{...}}"
  return entry.slot === undefined
    ? stack
    : `{Slot:${entry.slot}b,${stack.slice(1)}`;
}
