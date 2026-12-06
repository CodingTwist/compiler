// Typed views over NBT: read and change values, numbers and item lists in storage, entities and
// held items without naming `data`/`execute store` commands.
//
//   const bow = Crossbow.in(Selector.self(), Slot.MAINHAND);
//   bow.edit((data) => data.mag.slot(7).take(1));
//   cart.data.items().append(data.mag);
export { NbtView, ViewSlice, type ViewSource, type ScaledSet } from "./view";
export { Vec3View, RotationView, type Turn } from "./vectors";
export { EntitySnapshot } from "./snapshot";
export { ItemListView, StackView, type StoredStack } from "./items";
export { ListView } from "./list";
export { StorageData, type DataView, type FieldView } from "./types";
export { HeldData } from "./held";
