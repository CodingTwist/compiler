// Typed views over NBT: read and change values, numbers and item lists in storage, entities and
// held items without naming `data`/`execute store` commands.
//
//   const bow = Crossbow.in(Selector.self(), Slot.MAINHAND);
//   bow.edit((data) => data.mag.slot(7).take(1));
//   ctx.entity(cart).items().append(data.mag);
export { NbtView, type ViewSource } from "./view";
export { ItemListView, StackView, type StoredStack } from "./items";
export { ListView } from "./list";
export { StorageData, type DataView, type FieldView } from "./types";
export { HeldData } from "./held";
