// Lowers an item's settings to pre-1.20.5 NBT.
import { unsupported } from "../../../../versions/registry";
import { VersionProfile } from "../../../../versions/profile";
import { legacyModelData, renderEnchId } from "./components";
import type { ItemState } from "../../../values/item/state";
import { textSnbt } from "./text";

/** Pre-1.20.5 NBT fragments (between the `{}`). */
export function legacyNbt(state: ItemState, version: VersionProfile): string {
  if (state.hiddenTooltips.length > 0)
    unsupported("Item.hideTooltip()", "1.21.5", version);
  if (state.consumable !== undefined)
    unsupported("Item.consumable()", "1.21.2", version);
  if (state.itemName !== undefined)
    unsupported("Item.itemName()", "1.20.5", version);
  if (state.vanilla.length > 0) unsupported("Item.set()", "1.20.5", version);
  if (state.writtenBook !== undefined) {
    unsupported("Item.writtenBook()", "1.20.5", version);
  }
  const nbt: string[] = [];
  const display: string[] = [];
  if (state.customName !== undefined) {
    display.push(`Name:${textSnbt(state.customName)}`);
  }
  if (state.lore.length > 0) {
    display.push(`Lore:[${state.lore.map(textSnbt).join(",")}]`);
  }
  if (display.length) nbt.push(`display:{${display.join(",")}}`);
  if (state.customModelData !== undefined) {
    nbt.push(`CustomModelData:${state.customModelData}`);
  }
  if (state.itemModel !== undefined) {
    nbt.push(`CustomModelData:${legacyModelData(state.itemModel, version)}`);
  }
  if (state.enchantments.length > 0) {
    const entries = state.enchantments
      .map(([ench, level]) => `{id:"${renderEnchId(ench, version)}",lvl:${level}}`)
      .join(",");
    nbt.push(`Enchantments:[${entries}]`);
  }
  if (state.canPlaceOn.length > 0) {
    nbt.push(`CanPlaceOn:[${state.canPlaceOn.map((block) => `"${block}"`).join(",")}]`);
  }
  return nbt.join(",");
}
