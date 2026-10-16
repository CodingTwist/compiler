// `Trigger`: one advancement trigger with typed conditions, shared with predicate files.
import { BlockValue } from "../block";
import { Id } from "../id";
import type { Recipe } from "../resource.generated";
import { ItemValue } from "../item";
import { EntityPredicateSpec, LocationSpec } from "../predicate";
import { asItem, type ItemLike } from "../item/like";

/** JSON object Minecraft reads as one advancement criterion (`{ trigger, conditions? }`). */
export type CriterionJson = {
  trigger: string;
  conditions?: Record<string, unknown>;
};

/** What a {@link Trigger} listens for; the IR turns it into criterion JSON per version. */
export type TriggerSpec =
  | { kind: "using_item"; item: ItemValue }
  | {
      kind: "player_hurt_entity_holding";
      item: ItemValue;
      slot: "mainhand" | "offhand";
    }
  | { kind: "player_hurt_entity_matching"; entity: EntityPredicateSpec }
  | { kind: "location"; at: LocationSpec }
  | { kind: "player_matches"; player: EntityPredicateSpec }
  | { kind: "enter_block"; block: string | BlockValue }
  | { kind: "consume_item"; item: ItemValue }
  | { kind: "shot_crossbow"; item: ItemValue }
  | { kind: "player_killed_entity"; entity?: EntityPredicateSpec }
  | { kind: "placed_block"; block: string | Id | BlockValue; at?: LocationSpec; item?: ItemValue }
  | { kind: "inventory_changed"; items: ItemValue[] }
  | { kind: "player_interacted_with_entity"; entity: EntityPredicateSpec }
  | { kind: "item_used_on_block"; at: LocationSpec; item?: ItemValue }
  | { kind: "default_block_use"; at: LocationSpec }
  | { kind: "item_durability_changed"; item: ItemValue; durability?: number }
  | { kind: "recipe_unlocked"; recipe: string | Recipe }
  | { kind: "entity_hurt_player"; sourceEntity: EntityPredicateSpec }
  | { kind: "impossible" }
  | { kind: "raw"; trigger: string; conditions?: Record<string, unknown> };

/**
 * One advancement trigger with typed conditions.
 *
 *   Trigger.usingItem(wand)          // right-click / use of the item
 *   Trigger.playerHurtEntity(wand)   // attacked something while holding it
 */
export class Trigger {
  private constructor(readonly spec: TriggerSpec) {}

  /** `minecraft:using_item`: fires while the player uses `item`. */
  static usingItem(item: ItemLike): Trigger {
    return new Trigger({ kind: "using_item", item: asItem(item) });
  }

  /**
   * `minecraft:player_hurt_entity`: fires when the player damages an entity while holding
   * `item`.
   */
  static playerHurtEntity(
    item: ItemLike,
    slot: "mainhand" | "offhand" = "mainhand",
  ): Trigger {
    return new Trigger({ kind: "player_hurt_entity_holding", item: asItem(item), slot });
  }

  /**
   * `minecraft:player_hurt_entity`: fires when the player damages an entity matching `spec`.
   * Attacking an `interaction` entity fires it too, with no damage dealt.
   */
  static playerHurtEntityMatching(spec: EntityPredicateSpec): Trigger {
    return new Trigger({ kind: "player_hurt_entity_matching", entity: spec });
  }

  /**
   * `minecraft:location`: fires when the player is at a location matching `spec`.
   * Shares {@link LocationSpec} with predicates.
   */
  static location(spec: LocationSpec): Trigger {
    return new Trigger({ kind: "location", at: spec });
  }

  /**
   * `minecraft:location` on a whole player predicate: fires (about once a second) while the
   * player matches `spec`, e.g. holding a set of advancements.
   */
  static playerMatches(spec: EntityPredicateSpec): Trigger {
    return new Trigger({ kind: "player_matches", player: spec });
  }

  /** `minecraft:enter_block` - fires when the player steps into `block` (and its states). */
  static enterBlock(block: string | BlockValue): Trigger {
    return new Trigger({ kind: "enter_block", block });
  }

  /** `minecraft:consume_item` - fires when the player eats/drinks `item`. */
  static consumeItem(item: ItemLike): Trigger {
    return new Trigger({ kind: "consume_item", item: asItem(item) });
  }

  /**
   * `minecraft:shot_crossbow`: fires when the player shoots a crossbow matching `item`.
   * Runs after the projectiles spawn, so the reward can find them.
   */
  static shotCrossbow(item: ItemLike): Trigger {
    return new Trigger({ kind: "shot_crossbow", item: asItem(item) });
  }

  /**
   * `minecraft:player_killed_entity`: fires on killing an entity matching `spec` (any if
   * omitted).
   */
  static playerKilledEntity(spec?: EntityPredicateSpec): Trigger {
    return new Trigger({ kind: "player_killed_entity", entity: spec });
  }

  /** `minecraft:placed_block`: fires when the player places `block`, optionally at `at` and only from `item`. */
  static placedBlock(
    block: string | Id | BlockValue,
    at?: LocationSpec,
    item?: ItemLike,
  ): Trigger {
    return new Trigger({ kind: "placed_block", block, at, item: item && asItem(item) });
  }

  /**
   * `minecraft:inventory_changed`: fires on any inventory change, or only while the
   * inventory holds every one of `items`.
   */
  static inventoryChanged(...items: ItemLike[]): Trigger {
    return new Trigger({ kind: "inventory_changed", items: items.map(asItem) });
  }

  /**
   * `minecraft:player_interacted_with_entity`: fires when the player right-clicks an entity
   * matching `spec`, including an `interaction` entity.
   */
  static playerInteractedWithEntity(spec: EntityPredicateSpec): Trigger {
    return new Trigger({ kind: "player_interacted_with_entity", entity: spec });
  }

  /**
   * `minecraft:item_used_on_block`: fires when the player uses an item on a block at `at`,
   * optionally only with `item`.
   */
  static itemUsedOnBlock(at: LocationSpec, item?: ItemLike): Trigger {
    return new Trigger({ kind: "item_used_on_block", at, item: item && asItem(item) });
  }

  /** `minecraft:default_block_use`: fires when the player uses (right-clicks) a block at `at`. */
  static defaultBlockUse(at: LocationSpec): Trigger {
    return new Trigger({ kind: "default_block_use", at });
  }

  /**
   * `minecraft:item_durability_changed`: fires when `item` loses durability, or only when it
   * is left with `durability` (0 means it just broke).
   */
  static itemDurabilityChanged(item: ItemLike, durability?: number): Trigger {
    return new Trigger({ kind: "item_durability_changed", item: asItem(item), durability });
  }

  /** `minecraft:recipe_unlocked`: fires when the player learns `recipe`. */
  static recipeUnlocked(recipe: string | Recipe): Trigger {
    return new Trigger({ kind: "recipe_unlocked", recipe });
  }

  /** `minecraft:entity_hurt_player`: fires when an entity matching `sourceEntity` hurts the player. */
  static entityHurtPlayer(sourceEntity: EntityPredicateSpec): Trigger {
    return new Trigger({ kind: "entity_hurt_player", sourceEntity });
  }

  /** `minecraft:impossible` - never fires on its own; grant it via `/advancement grant`. */
  static impossible(): Trigger {
    return new Trigger({ kind: "impossible" });
  }

  /** Escape hatch: a trigger by id with already-built conditions. */
  static of(trigger: string, conditions?: Record<string, unknown>): Trigger {
    return new Trigger({ kind: "raw", trigger, conditions });
  }
}
