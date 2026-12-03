// SNBT values: typed numbers, serialized compounds and NBT paths.
export * from "./numbers";
export * from "./snbt";
// Paths are made by typed views; the `NbtPath(...)` factory is internal (`helix/internal`).
export { NbtPathValue, type PlainNbt } from "./path";
export type { NbtPath } from "./path";
