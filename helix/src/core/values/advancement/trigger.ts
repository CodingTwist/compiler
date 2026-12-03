// `Trigger`: one advancement trigger with typed conditions, shared with predicate files.
import { BlockValue } from "../block";
import type { Recipe } from "../resource.generated";
import type { RecipeRef } from "../recipe";
import { ItemValue } from "../item";
import { EntityPredicateSpec, LocationSpec, Predicate } from "../predicate";
import { asItem, type ItemLike } from "../item/like";
import { TRIGGERS, type TriggerConditions } from "./triggers.generated";

/** JSON object Minecraft reads as one advancement criterion (`{ trigger, conditions? }`). */
export type CriterionJson = {
  trigger: string;
  conditions?: Record<string, unknown>;
};

/** What a {@link Trigger} listens for; the IR turns it into criterion JSON per version. */
export type TriggerSpec =
  | {
      kind: "vanilla";
      id: keyof TriggerConditions;
      conditions: Record<string, unknown>;
    }
  | {
      kind: "placed_block";
      block: BlockValue;
      at?: LocationSpec;
      item?: ItemValue;
    }
  | { kind: "item_used_on_block"; at: LocationSpec; item?: ItemValue }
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
    return Trigger.of("using_item", { item });
  }

  /**
   * `minecraft:player_hurt_entity`: fires when the player damages an entity while holding
   * `item`.
   */
  static playerHurtEntity(
    item: ItemLike,
    slot: "mainhand" | "offhand" = "mainhand",
  ): Trigger {
    return Trigger.of("player_hurt_entity", {
      player: Predicate.holding(asItem(item), slot),
    });
  }

  /**
   * `minecraft:player_hurt_entity`: fires when the player damages an entity matching `spec`.
   * Attacking an `interaction` entity fires it too, with no damage dealt.
   */
  static playerHurtEntityMatching(spec: EntityPredicateSpec): Trigger {
    return Trigger.of("player_hurt_entity", { entity: spec });
  }

  /**
   * `minecraft:location`: fires when the player is at a location matching `spec`.
   * Shares {@link LocationSpec} with predicates.
   */
  static location(spec: LocationSpec): Trigger {
    return Trigger.of("location", { player: { location: spec } });
  }

  /**
   * `minecraft:location` on a whole player predicate: fires (about once a second) while the
   * player matches `spec`, e.g. holding a set of advancements.
   */
  static playerMatches(spec: EntityPredicateSpec): Trigger {
    return Trigger.of("location", { player: spec });
  }

  /** `minecraft:enter_block` - fires when the player steps into `block` (and its states). */
  static enterBlock(block: BlockValue): Trigger {
    return Trigger.of("enter_block", { block });
  }

  /** `minecraft:consume_item` - fires when the player eats/drinks `item`. */
  static consumeItem(item: ItemLike): Trigger {
    return Trigger.of("consume_item", { item });
  }

  /**
   * `minecraft:shot_crossbow`: fires when the player shoots a crossbow matching `item`.
   * Runs after the projectiles spawn, so the reward can find them.
   */
  static shotCrossbow(item: ItemLike): Trigger {
    return Trigger.of("shot_crossbow", { item });
  }

  /**
   * `minecraft:player_killed_entity`: fires on killing an entity matching `spec` (any if
   * omitted).
   */
  static playerKilledEntity(spec?: EntityPredicateSpec): Trigger {
    return Trigger.of("player_killed_entity", { entity: spec });
  }

  /** `minecraft:placed_block`: fires when the player places `block`, optionally at `at` and only from `item`. */
  static placedBlock(
    block: BlockValue,
    at?: LocationSpec,
    item?: ItemLike,
  ): Trigger {
    return new Trigger({
      kind: "placed_block",
      block,
      at,
      item: item && asItem(item),
    });
  }

  /**
   * `minecraft:inventory_changed`: fires on any inventory change, or only while the
   * inventory holds every one of `items`.
   */
  static inventoryChanged(...items: ItemLike[]): Trigger {
    return Trigger.of("inventory_changed", items.length ? { items } : {});
  }

  /**
   * `minecraft:player_interacted_with_entity`: fires when the player right-clicks an entity
   * matching `spec`, including an `interaction` entity.
   */
  static playerInteractedWithEntity(spec: EntityPredicateSpec): Trigger {
    return Trigger.of("player_interacted_with_entity", {
      entity: Predicate.entity(spec, "this"),
    });
  }

  /**
   * `minecraft:item_used_on_block`: fires when the player uses an item on a block at `at`,
   * optionally only with `item`.
   */
  static itemUsedOnBlock(at: LocationSpec, item?: ItemLike): Trigger {
    return new Trigger({
      kind: "item_used_on_block",
      at,
      item: item && asItem(item),
    });
  }

  /** `minecraft:default_block_use`: fires when the player uses (right-clicks) a block at `at`. */
  static defaultBlockUse(at: LocationSpec): Trigger {
    return Trigger.of("default_block_use", { location: at });
  }

  /**
   * `minecraft:item_durability_changed`: fires when `item` loses durability, or only when it
   * is left with `durability` (0 means it just broke).
   */
  static itemDurabilityChanged(item: ItemLike, durability?: number): Trigger {
    return Trigger.of("item_durability_changed", { item, durability });
  }

  /** `minecraft:recipe_unlocked`: fires when the player learns `recipe`. */
  static recipeUnlocked(recipe: string | Recipe): Trigger {
    return Trigger.of("recipe_unlocked", { recipes: recipe });
  }

  /**
   * `minecraft:recipe_crafted`: fires when the player takes `recipe`'s result, or only when
   * the grid held every one of `ingredients`. Ingredients match components; the recipe can't.
   */
  static recipeCrafted(
    recipe: string | Recipe | RecipeRef,
    ...ingredients: ItemLike[]
  ): Trigger {
    return Trigger.of("recipe_crafted", {
      recipes: typeof recipe === "string" ? recipe : recipe.render(),
      ingredients: ingredients.length ? ingredients : undefined,
    });
  }

  /** `minecraft:entity_hurt_player`: fires when an entity matching `sourceEntity` hurts the player. */
  static entityHurtPlayer(sourceEntity: EntityPredicateSpec): Trigger {
    return Trigger.of("entity_hurt_player", { damage: { sourceEntity } });
  }

  /** `minecraft:impossible` - never fires on its own; grant it via `/advancement grant`. */
  static impossible(): Trigger {
    return Trigger.of("impossible");
  }

  /**
   * Any vanilla trigger with its typed conditions, e.g.
   * `Trigger.of("bred_animals", { child: { type: EntityType.MULE } })`.
   */
  static of<K extends keyof TriggerConditions>(
    id: K | `minecraft:${K}`,
    ...conditions: object extends TriggerConditions[K]
      ? [TriggerConditions[K]?]
      : [TriggerConditions[K]]
  ): Trigger {
    const bare = id.replace(/^minecraft:/, "") as K;
    const schema = TRIGGERS[bare];
    if (!schema)
      throw new Error(
        `Trigger.of: no vanilla trigger "${id}"; use Trigger.raw for others`,
      );
    const given = (conditions[0] ?? {}) as Record<string, unknown>;
    // Item stand-ins resolve here, at the boundary.
    const out: Record<string, unknown> = {};
    for (const field of schema.fields) {
      const x = given[field.name];
      if (x === undefined) continue;
      out[field.name] =
        field.kind === "item"
          ? asItem(x as ItemLike)
          : field.kind === "items"
            ? (x as ItemLike[]).map(asItem)
            : x;
    }
    const unknown = Object.keys(given).filter(
      (key) => given[key] !== undefined && !(key in out),
    );
    if (unknown.length)
      throw new Error(
        `Trigger.of("${bare}"): no condition ${unknown.join(", ")}`,
      );
    return new Trigger({ kind: "vanilla", id: bare, conditions: out });
  }

  /** Escape hatch for a non-vanilla trigger: its id with already-built conditions. */
  static raw(trigger: string, conditions?: Record<string, unknown>): Trigger {
    return new Trigger({ kind: "raw", trigger, conditions });
  }
}
