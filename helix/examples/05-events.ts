// A healing apple item, its recipe, a loot drop, and event-driven reactions.
import {
  AdvancementDef,
  Color,
  definePack,
  Detect,
  Item,
  LootPool,
  LootTableDef,
  MobEffect,
  Predicate,
  RecipeDef,
  Selector,
  text,
  Trigger,
} from "../src";

export default definePack((dp) => {
  const healApple =
    Item.GOLDEN_APPLE.named("Healing Apple").lore("Mends wounds");

  dp.recipe(
    "healing_apple",
    RecipeDef.shaped(
      ["GGG", "GAG", "GGG"],
      { G: Item.GOLD_NUGGET, A: Item.APPLE },
      healApple,
    ),
  );

  dp.lootTable(
    "chests/clinic",
    new LootTableDef("chest").pool(
      new LootPool().rolls(2).item(healApple).empty(3),
    ),
  );

  const sneaking = dp.predicate(
    "sneaking",
    Predicate.entity({ flags: { is_sneaking: true } }),
  );

  // Fires once per eat, zero cost otherwise.
  dp.event("ate_apple", Trigger.consumeItem(healApple), (ctx) => {
    ctx.effect().give(Selector.self(), MobEffect.REGENERATION, 10, 1); // 10s, level II
    ctx.if(Detect.predicate(sneaking), (ctx) =>
      ctx.tellraw(Selector.self(), text("You savour it.").color(Color.GREEN)),
    );
  });

  // A plain advancement: a record in the player's advancement screen, no reward.
  dp.advancement(
    "first_apple",
    new AdvancementDef().criterion("ate", Trigger.consumeItem(healApple)),
  );
});
