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
export function hasStructuredData(s: ItemState): boolean {
  return (
    s.customName !== undefined ||
    s.itemName !== undefined ||
    s.customModelData !== undefined ||
    s.itemModel !== undefined ||
    s.enchantments.length > 0 ||
    s.lore.length > 0 ||
    s.canPlaceOn.length > 0 ||
    s.hiddenTooltips.length > 0 ||
    s.hideWholeTooltip !== undefined ||
    s.container !== undefined ||
    s.writtenBook !== undefined ||
    s.consumable !== undefined ||
    s.extraComponents.length > 0 ||
    s.vanilla.length > 0 ||
    s.removed.length > 0
  );
}

/** The normalized item id with no data/components (`minecraft:diamond`, `#minecraft:planks`). */
export function baseId(s: ItemState): string {
  if (s.id === "*") return "*";
  return s.id.startsWith("#")
    ? "#" + normalizeId(s.id.slice(1))
    : normalizeId(s.id);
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
