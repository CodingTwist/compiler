import type { Enchantment } from "../resource.generated";
import type { Id } from "../id";
import type { BlockValue } from "../block";
import type { ItemValue } from "../item";
import type { PredicateRef } from "./ref";
import type { Score } from "../../frontend/nodes/score";
import {
  SLOTS,
  type Bound,
  type DamageSourceSpec,
  type EntityPredicateSpec,
  type EntityTarget,
  type EquipmentSpec,
  type LocationSpec,
  type ScoreBound,
  type SlotRange,
} from "./types";
import { asItem, type ItemLike } from "../item/like";
import { resolveItems } from "../schema/resolve";
import {
  LOOT_CONDITIONS,
  type LootConditionArgs,
} from "../schema/vanilla.generated";

/** One predicate condition; the IR turns it into condition JSON per version. */
export type PredicateSpec =
  | { kind: "vanilla"; id: keyof LootConditionArgs; args: object }
  | { kind: "entity"; spec: EntityPredicateSpec; who: EntityTarget }
  | { kind: "scores"; scores: Record<string, ScoreBound>; who: EntityTarget }
  | { kind: "score_value"; name: string; objective: string; range: ScoreBound }
  | {
      kind: "block_state";
      block: BlockValue;
      properties?: Record<string, string>;
    }
  | { kind: "location"; spec: LocationSpec; offset?: [number, number, number] }
  | { kind: "weather"; spec: { raining?: boolean; thundering?: boolean } }
  | { kind: "time_check"; value: Bound; period?: number; clock?: string | Id }
  | { kind: "environment_attribute"; attribute: string | Id; value: unknown }
  | { kind: "random_chance"; chance: number }
  | { kind: "match_tool"; item: ItemValue }
  | { kind: "killed_by_player"; inverse?: boolean }
  | { kind: "survives_explosion" }
  | {
      kind: "table_bonus";
      enchantment: string | Enchantment;
      chances: number[];
    }
  | { kind: "damage_source"; spec: DamageSourceSpec }
  | { kind: "enchantment_active"; active: boolean }
  | {
      kind: "random_chance_with_bonus";
      enchantment: string | Enchantment;
      chance: number;
      perLevel: number;
    }
  | { kind: "reference"; ref: PredicateRef | Id | string }
  | { kind: "all_of" | "any_of"; terms: Predicate[] }
  | { kind: "inverted"; term: Predicate };

/**
 * A predicate condition tree, registered with {@link Datapack.predicate}.
 *
 * Write an entity check once (NBT included) and reference it from selectors or `execute if
 * predicate`, instead of repeating `nbt={...}`.
 *
 *   const sleeping = dp.predicate("sleeping",
 *     Predicate.entity({ nbt: Nbt({ SleepTimer: Short(100) }) }));
 *   Selector.allPlayers().predicate(sleeping)   // @a[predicate=ns:sleeping]
 */
export class Predicate {
  private constructor(readonly spec: PredicateSpec) {}

  /**
   * Any vanilla condition, with its arguments typed from vanilla-mcdoc. Keys are camelCase;
   * renamed keys and changed forms are written per version, and one the target lacks throws.
   *
   *   Predicate.of("time_check", { clock: "minecraft:overworld", value: { min: 0, max: 12000 }, period: 24000 })
   */
  static of<K extends keyof LootConditionArgs>(
    id: K | `minecraft:${K}`,
    ...args: object extends LootConditionArgs[K]
      ? [LootConditionArgs[K]?]
      : [LootConditionArgs[K]]
  ): Predicate {
    const bare = id.replace(/^minecraft:/, "") as K;
    if (!(bare in LOOT_CONDITIONS))
      throw new Error(`no vanilla condition ${id}`);
    return new Predicate({
      kind: "vanilla",
      id: bare,
      args: resolveItems(args[0] ?? {}),
    });
  }

  // ---- entities ------------------------------------------------------------

  /** `entity_properties` - match `who` (default the looked-at entity) against typed properties. */
  static entity(
    spec: EntityPredicateSpec,
    who: EntityTarget = "this",
  ): Predicate {
    return new Predicate({ kind: "entity", spec, who });
  }

  /** `entity_scores` - objective bounds on `who`'s scores. */
  static scores(
    scores: Record<string, ScoreBound>,
    who: EntityTarget = "this",
  ): Predicate {
    return new Predicate({ kind: "scores", scores, who });
  }

  /** Matches an entity holding `item` in `slot` (default main hand). Replaces `nbt={SelectedItem:...}`. */
  static holding(
    item: ItemLike,
    slot: keyof EquipmentSpec = "mainhand",
    who: EntityTarget = "this",
  ): Predicate {
    return Predicate.entity({ equipment: { [slot]: asItem(item) } }, who);
  }

  /** Matches an entity carrying `item` anywhere in the slot range (default whole inventory). */
  static carrying(
    item: ItemLike,
    range: SlotRange = SLOTS.INVENTORY,
    who: EntityTarget = "this",
  ): Predicate {
    return Predicate.entity({ slots: { [range]: asItem(item) } }, who);
  }

  // ---- world ---------------------------------------------------------------

  /**
   * `value_check` - passes when `score` is in `range`.
   *
   * `score` must belong to a fake player like `#x`, since the check has no entity to read.
   */
  static scoreValue(score: Score, range: ScoreBound): Predicate {
    const name = score.target.target;
    if (typeof name !== "string")
      throw new Error(
        "Predicate.scoreValue needs a fake-player score like #x, not a selector",
      );
    // The range is compared raw, so a scaled score would silently test the wrong units.
    if (score.scale !== 1)
      throw new Error("Predicate.scoreValue doesn't support scaled scores");
    return new Predicate({
      kind: "score_value",
      name,
      objective: score.objective.getName(),
      range,
    });
  }

  /** `block_state_property` - the block being checked plus optional blockstate values. */
  static blockState(
    block: BlockValue,
    properties?: Record<string, string>,
  ): Predicate {
    return new Predicate({ kind: "block_state", block, properties });
  }

  /** `location_check` - facts about the location being evaluated, optionally `offset` from it. */
  static location(
    spec: LocationSpec,
    offset?: [number, number, number],
  ): Predicate {
    return new Predicate({ kind: "location", spec, offset });
  }

  /** `weather_check`. */
  static weather(spec: { raining?: boolean; thundering?: boolean }): Predicate {
    return new Predicate({ kind: "weather", spec });
  }

  /** `time_check` - the clock's tick, modulo `period` (24000 for time of day). `clock` is required on 26.1+. */
  static timeCheck(spec: {
    value: Bound;
    period?: number;
    clock?: string | Id;
  }): Predicate {
    return new Predicate({ kind: "time_check", ...spec });
  }

  /** `environment_attribute_check` - an environment attribute's value at the location. 26.1+. */
  static environmentAttribute(
    attribute: string | Id,
    value: unknown,
  ): Predicate {
    return new Predicate({ kind: "environment_attribute", attribute, value });
  }

  /** `random_chance` - passes with probability `chance` (0..1). */
  static randomChance(chance: number): Predicate {
    return new Predicate({ kind: "random_chance", chance });
  }

  // ---- loot context --------------------------------------------------------

  /** `match_tool`: the tool matches `item`. For loot and mining; use `Selector.holding(item)` for held items. */
  static matchTool(item: ItemLike): Predicate {
    return new Predicate({ kind: "match_tool", item: asItem(item) });
  }

  /** `killed_by_player` - a player dealt the killing blow, or didn't with `inverse`. */
  static killedByPlayer(inverse?: boolean): Predicate {
    return new Predicate({ kind: "killed_by_player", inverse });
  }

  /** `survives_explosion` - passes with `1 / explosion radius`, as block drops do. */
  static survivesExplosion(): Predicate {
    return new Predicate({ kind: "survives_explosion" });
  }

  /** `table_bonus` - the chance for each level of `enchantment` on the tool, level 0 first. */
  static tableBonus(
    enchantment: string | Enchantment,
    chances: number[],
  ): Predicate {
    return new Predicate({ kind: "table_bonus", enchantment, chances });
  }

  /** `damage_source_properties` - the damage that caused the loot. */
  static damageSource(spec: DamageSourceSpec): Predicate {
    return new Predicate({ kind: "damage_source", spec });
  }

  /** `enchantment_active_check` - only inside enchantment effects. 1.21+. */
  static enchantmentActive(active: boolean): Predicate {
    return new Predicate({ kind: "enchantment_active", active });
  }

  /**
   * `chance` plus `perLevel` per level of `enchantment` on the killer's weapon.
   *
   * Before 1.21 only looting works (`random_chance_with_looting`).
   */
  static randomChanceWithBonus(
    enchantment: string | Enchantment,
    chance: number,
    perLevel: number,
  ): Predicate {
    return new Predicate({
      kind: "random_chance_with_bonus",
      enchantment,
      chance,
      perLevel,
    });
  }

  /** `reference` - defer to another predicate by id. */
  static reference(ref: PredicateRef | Id | string): Predicate {
    return new Predicate({ kind: "reference", ref });
  }

  // ---- combinators ---------------------------------------------------------

  /** `all_of` - passes only if every term passes (logical AND). */
  static all(...terms: Predicate[]): Predicate {
    return new Predicate({ kind: "all_of", terms });
  }

  /** `any_of` - passes if any term passes (logical OR). */
  static any(...terms: Predicate[]): Predicate {
    return new Predicate({ kind: "any_of", terms });
  }

  /** `inverted` - passes iff `term` fails (logical NOT). */
  static not(term: Predicate): Predicate {
    return new Predicate({ kind: "inverted", term });
  }

  /** This predicate inverted. */
  not(): Predicate {
    return Predicate.not(this);
  }

  /** This predicate AND-ed with more terms. */
  and(...terms: Predicate[]): Predicate {
    return Predicate.all(this, ...terms);
  }

  /** This predicate OR-ed with more terms. */
  or(...terms: Predicate[]): Predicate {
    return Predicate.any(this, ...terms);
  }
}
