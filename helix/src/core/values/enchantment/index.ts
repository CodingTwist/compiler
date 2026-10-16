/**
 * Data-driven enchantments (1.21+): every vanilla effect component, effect and level-based value.
 *
 *   dp.enchantment("pig_bolts", { description: "Pig Bolts", supportedItems: "minecraft:crossbow",
 *     slots: ["mainhand"], effects: { hitBlock: [{ effect: EntityEffect.summonEntity({ entity: EntityType.PIG }) }] } });
 */
export * from "./level-based";
export * from "./value-effect";
export * from "./entity-effect";
export * from "./location-effect";
export * from "./components";
export * from "./def";
