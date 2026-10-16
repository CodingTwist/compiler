import { ResourceId } from "./resource";
import { LootFunction } from "./loot-function";

/**
 * An item modifier, registered with `Datapack.itemModifier`: a list of
 * {@link LootFunction}s.
 *
 *   dp.itemModifier("sharpen",
 *     new ItemModifier().apply(LootFunction.of("set_name", { name: "Sharpened" })));
 */
export class ItemModifier {
  readonly functions: LootFunction[] = [];

  /** Append a function to the modifier chain (applied in order). */
  apply(fn: LootFunction): this {
    this.functions.push(fn);
    return this;
  }
}

/**
 * A reference to a registered item modifier (`<ns>:name`), usable wherever `item modify`
 * takes one.
 */
export class ItemModifierRef extends ResourceId<"minecraft:loot_modifier"> {
  constructor(id: string) {
    super(id, "minecraft:loot_modifier");
  }
}

/**
 * An unregistered {@link ItemModifier} passed straight to `item modify`, written into the command.
 * @internal
 */
export class InlineItemModifier extends ResourceId<"minecraft:loot_modifier"> {
  constructor(readonly modifier: ItemModifier) {
    super("", "minecraft:loot_modifier");
  }
}
