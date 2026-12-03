// The `data` facade for storages and blocks; an entity's is `sel.data`.
//
//   const state = asCaller.storage(dp.storage("state"));
//   state.set("players", Selector.self().data.at("SelectedItem"));
//   state.get("players");
import { Storage } from "../values/storage";
import { Pos } from "../values";
import { FunctionContext } from "./context";
import { NbtHolder } from "./nodes/nbt-holder";

export { NbtRef } from "./nodes/nbt_ref";
export { NbtHolder, type DataSource } from "./nodes/nbt-holder";

declare module "./context" {
  interface FunctionContext {
    /** Command storage as an NBT holder: `ctx.storage(dp.storage("state")).set(...)`. */
    storage(id: Storage): NbtHolder;
    /** A block's NBT as a holder: `ctx.block(Pos.here()).remove("Items[0]")`. */
    block(pos: Pos): NbtHolder;
  }
}

FunctionContext.prototype.storage = function (
  this: FunctionContext,
  id: Storage,
) {
  return new NbtHolder(this, { kind: "storage", locator: id });
};
FunctionContext.prototype.block = function (this: FunctionContext, pos: Pos) {
  return new NbtHolder(this, { kind: "block", locator: pos });
};
