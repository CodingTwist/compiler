// One advancement per vanilla trigger, every condition set, so the server's parser checks
// helix's generated trigger schema.
import { AdvancementDef, Block, Item, Trigger, type Datapack } from "@helix-mc/helix";
import { TRIGGERS, type TriggerField } from "@helix-mc/helix/internal";

const IDS: Record<string, string> = {
  from: "minecraft:overworld",
  to: "minecraft:the_nether",
  recipes: "minecraft:stick",
  lootTables: "minecraft:chests/simple_dungeon",
};

/** A value every field of its kind accepts. */
function sample(field: TriggerField): unknown {
  switch (field.kind) {
    case "entity":
      return { type: "minecraft:zombie" };
    case "entities":
      return [{ type: "minecraft:zombie" }];
    case "location":
    case "position":
      return { biome: "minecraft:plains" };
    case "item":
      return Item.STICK;
    case "items":
      return [Item.STICK];
    case "bound":
      return { min: 1 };
    case "bounds":
      return Object.fromEntries(
        (field.keys ?? []).map((key) => [
          key.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase()),
          1,
        ]),
      );
    case "distance":
      return { absolute: { max: 5 } };
    case "effects":
      return [{ effect: "minecraft:speed", amplifier: { min: 1 } }];
    case "damage":
      return {
        dealt: { min: 1 },
        sourceEntity: { type: "minecraft:zombie" },
        type: { isDirect: true },
      };
    case "damageSource":
      return { isDirect: true };
    case "int":
      return 1;
    case "id":
      return IDS[field.name];
    case "potion":
      return "minecraft:swiftness";
    case "block":
      return Block("oak_stairs").state({ half: "top" });
  }
}

/** Adds `triggers/<id>` for every current trigger; returns the advancement names. */
export function everyTrigger(dp: Datapack): string[] {
  const names: string[] = [];
  // proof runs the newest version, so whatever has no `until` exists there.
  for (const [id, schema] of Object.entries(TRIGGERS)) {
    if (schema.until) continue;
    const conditions = Object.fromEntries(
      schema.fields.filter((field) => !field.until).map((field) => [field.name, sample(field)]),
    );
    dp.advancement(
      `triggers/${id}`,
      new AdvancementDef().criterion(
        "t",
        Trigger.of(id as "tick", conditions as never),
      ),
    );
    names.push(`${dp.name}:triggers/${id}`);
  }
  return names;
}
