// What an item has been told, before it is rendered for a version or use.
import { normalizeId } from "../../../versions/registry";
import { TellrawPart } from "../../frontend/nodes/tellraw_part";
import { ModelRef } from "../model";
import type { CommandValue, LoweredValue } from "../value";
import type { ItemValue } from "./value";
import type { Consumable } from "./consumable";

/** The settings behind an `ItemValue`. */
export interface ItemState {
  id: string;
  count?: number;
  customName?: TextComponent;
  itemName?: TextComponent;
  customModelData?: number;
  itemModel?: ModelRef | string;
  enchantments: [string | CommandValue, number][];
  lore: TextComponent[];
  canPlaceOn: string[];
  /** Components named in `tooltip_display.hidden_components`. */
  hiddenTooltips: string[];
  /** `tooltip_display.hide_tooltip`: no tooltip at all. */
  hideWholeTooltip?: boolean;
  /** `container` contents as `[slot, item]` pairs. */
  container?: [number, ItemValue][];
  writtenBook?: {
    title: string;
    author: string;
    pages: (TellrawPart | string | TellrawPart[])[];
    generation?: 0 | 1 | 2 | 3;
  };
  consumable?: Consumable;
  /** Raw components: `value` is raw SNBT, a value, or items as a stack-NBT list. */
  extraComponents: {
    name: string;
    value: string | CommandValue | LoweredValue | ItemValue[];
    key?: string;
    json?: unknown;
  }[];
  subPredicates: { type: string; json: unknown }[];
  /** Components an item predicate requires present, whatever their value. */
  present: string[];
  /** Predicates test only the id and `custom_data`. */
  matchByData?: boolean;
  /** Components set with `.set(id, value)`, typed from vanilla-mcdoc. */
  vanilla: { id: string; value: unknown }[];
  /** Component ids (`minecraft:x`) the stack drops, written `!minecraft:x`. */
  removed: string[];
}

/** Whether any structured data/components have been defined. */
export function hasStructuredData(state: ItemState): boolean {
  return (
    state.customName !== undefined ||
    state.itemName !== undefined ||
    state.customModelData !== undefined ||
    state.itemModel !== undefined ||
    state.enchantments.length > 0 ||
    state.lore.length > 0 ||
    state.canPlaceOn.length > 0 ||
    state.hiddenTooltips.length > 0 ||
    state.hideWholeTooltip !== undefined ||
    state.container !== undefined ||
    state.writtenBook !== undefined ||
    state.consumable !== undefined ||
    state.extraComponents.length > 0 ||
    state.vanilla.length > 0 ||
    state.removed.length > 0
  );
}

/** The normalized item id with no data/components (`minecraft:diamond`, `#minecraft:planks`). */
export function baseId(state: ItemState): string {
  if (state.id === "*") return "*";
  return state.id.startsWith("#")
    ? "#" + normalizeId(state.id.slice(1))
    : normalizeId(state.id);
}

/**
 * Text for item names and lore: a string or a styled text component object.
 *
 *   item.named("Excalibur")
 *   item.named(text("Time Lantern").color(Color.AQUA).italic(false))
 *   item.named({ text: "Time Lantern", color: "aqua", italic: false })
 *   item.named([text("Time "), text("Lantern").color(Color.AQUA)])
 */
export type TextComponent =
  | string
  | TellrawPart
  | TellrawPart[]
  | Record<string, unknown>;
