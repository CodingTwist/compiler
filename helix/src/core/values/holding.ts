import type { Datapack } from "../ir/datapack";
import { Predicate, PredicateRef, type EquipmentSpec } from "./predicate";
import { asItem, type ItemLike } from "./item/like";

/** Options for {@link holdingPredicate}. */
export interface HoldingOptions {
  /** Equipment slot to test (default `mainhand` - a player's selected item). */
  slot?: keyof EquipmentSpec;
  /**
   * Match the item's full components, not just its id.
   *
   * Off by default so items sharing a base id share one predicate file. Turn on to tell
   * apart items
   * with the same id and different components.
   */
  exact?: boolean;
}

/** `minecraft:foo` / `#minecraft:bar` -> filesystem-safe `foo` / `bar`. */
function slugify(baseId: string): string {
  return baseId
    .replace(/^minecraft:/, "")
    .replace(/[^a-z0-9_]+/gi, "_")
    .toLowerCase();
}

/** Tiny deterministic (djb2) hash -> base36, for disambiguating exact-match slugs. */
function shortHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

/** The `zzz/holding/<slug>` predicate name for `item`, shared by spool and twine. */
export function holdingPredicateName(
  like: ItemLike,
  opts: HoldingOptions,
  _dp: Datapack,
): string {
  const item = asItem(like);
  // The slot is in the name, so a mainhand and an offhand check of one item don't share a file.
  const base =
    slugify(item.baseId()) +
    (opts.slot && opts.slot !== "mainhand" ? `_${opts.slot}` : "");
  // A matchByData item is told apart by its data, so it can't share the base id's file.
  return opts.exact || item.state.matchByData
    ? `zzz/holding/${base}_${shortHash(JSON.stringify(item.state))}`
    : `zzz/holding/${base}`;
}

/**
 * Registers the holding predicate for `item` once and returns its ref.
 * Built with {@link Predicate.holding} from the same item you give.
 */
export function holdingPredicate(
  dp: Datapack,
  like: ItemLike,
  opts: HoldingOptions = {},
): PredicateRef | string {
  const item = asItem(like);
  const name = holdingPredicateName(item, opts, dp);
  return dp.predicateDefs.has(name)
    ? `${dp.name}:${name}`
    : dp.predicate(name, Predicate.holding(item, opts.slot ?? "mainhand"));
}
