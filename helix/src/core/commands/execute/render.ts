// Renders one `execute` clause, and says what it shares with and does to other lines.
import { VersionProfile } from "../../../versions/profile";
import {
  entityWriteEffect,
  pureClause,
  selectorClause,
  Effect,
  type SharedClause,
} from "../../ir/line-info";
import { Score } from "../../frontend/nodes/score";
import { Relation } from "../../values";
import { isRelativePos } from "../../values/pos";
import { renderArg } from "../../ir/command-builder";
import { renderValue } from "../../ir/lower/render";
import { itemPredicateArg } from "../../ir/lower/item/forms";
import { renderExistence } from "../../ir/lower/selector";
import { SelectorBase } from "../selector";
import type { Clause } from "./types";
import { unsupported } from "../../../versions/registry";
import { atLeast } from "../../ir/lower/since";
import { toSnbt } from "../../ir/lower/nbt/snbt";
import { predicateJson } from "../../ir/lower/predicate";
import type { NbtInput } from "../../values/nbt";

/** `c` as a clause other lines may share, given its rendered `text`. */
export function shared(c: Clause, text: string): SharedClause | undefined {
  switch (c.k) {
    case "as":
    case "at":
    case "positionedAs":
    case "rotatedAs":
    case "facingEntity": {
      const moves = c.k === "at" || c.k === "positionedAs";
      const s = selectorClause(text, c.sel.build(), c.k === "as", moves);
      return s && moves ? { ...s, relocates: true } : s;
    }
    case "on":
      // Only a move, dismount or kill changes who rides `@s`.
      return c.relation === Relation.PASSENGERS
        ? { text, kind: "self", scans: false, forks: true }
        : { text, kind: "other", scans: false, forks: false };
    case "positioned":
      return isRelativePos(c.pos)
        ? pureClause(text)
        : { ...pureClause(text), relocates: true };
    case "in":
    case "positionedOver":
    case "rotated":
    case "facing":
    case "anchored":
    case "align":
      return pureClause(text);
    // Conditions and stores belong to their own line. No `default`, so a new clause kind
    // must be decided here.
    case "entity": {
      // On `@s` it filters the executor just as `as @s[...]` does.
      const sel = c.sel.build();
      return c.mode === "if" && sel.base === SelectorBase.SELF
        ? selectorClause(text, sel, true)
        : undefined;
    }
    case "scoreMatches":
    case "scoreCompare":
    case "items":
    case "block":
    case "itemsBlock":
    case "dimension":
    case "entityData":
    case "storageData":
    case "blockData":
    case "predicate":
    case "callFunction":
    case "storeScore":
    case "storeEntity":
    case "storeStorage":
    case "storeBlock":
    case "storeBossbar":
    case "summon":
      return undefined;
  }
}

/**
 * Whether `c` keeps a line where it runs and writes nothing, so a line built from such
 * clauses can be `placed`.
 */
export function staysPlaced(c: Clause): boolean {
  switch (c.k) {
    case "positioned":
    case "block":
    case "itemsBlock":
    case "blockData":
      return isRelativePos(c.pos);
    case "as":
    case "on":
    case "rotated":
    case "rotatedAs":
    case "facing":
    case "facingEntity":
    case "anchored":
    case "align":
    case "in":
    case "positionedOver":
    case "scoreMatches":
    case "scoreCompare":
    case "entity":
    case "items":
    case "dimension":
    case "entityData":
    case "storageData":
      return true;
    // `at`/`positioned as` move every position to the same entity; predicates may read
    // blocks anywhere; the rest run code or write.
    case "at":
    case "positionedAs":
    case "predicate":
    case "callFunction":
    case "storeScore":
    case "storeEntity":
    case "storeStorage":
    case "storeBlock":
    case "storeBossbar":
    case "summon":
      return false;
  }
}

/** What `c` itself writes. */
export function effect(c: Clause): Effect {
  if (c.k === "summon") return Effect.EDITS;
  return c.k === "storeEntity" ? entityWriteEffect(c.path) : Effect.NONE;
}

function score(s: Score, v: VersionProfile): string {
  return `${renderArg(s.target, v)} ${s.objective.objective}`;
}

/** The command text of `c`. `existence` lets entity tests stop at the first match. */
export function clause(
  c: Clause,
  v: VersionProfile,
  ns: string,
  existence: boolean,
): string {
  switch (c.k) {
    case "as":
      return `as ${renderArg(c.sel, v)}`;
    case "at":
      return `at ${renderArg(c.sel, v)}`;
    case "in":
      return `in ${c.dim.render()}`;
    case "positioned":
      return `positioned ${renderArg(c.pos, v)}`;
    case "positionedAs":
      return `positioned as ${renderArg(c.sel, v)}`;
    case "positionedOver":
      return `positioned over ${c.heightmap}`;
    case "rotated":
      return `rotated ${renderArg(c.rot, v)}`;
    case "rotatedAs":
      return `rotated as ${renderArg(c.sel, v)}`;
    case "facing":
      return `facing ${renderArg(c.pos, v)}`;
    case "facingEntity":
      return `facing entity ${renderArg(c.sel, v)} ${c.anchor}`;
    case "anchored":
      return `anchored ${c.anchor}`;
    case "on":
      return `on ${c.relation}`;
    case "align":
      return `align ${c.axes}`;
    case "summon":
      return `summon ${renderArg(c.entity, v)}`;
    case "scoreMatches":
      return `${c.mode} score ${score(c.score, v)} matches ${c.range}`;
    case "scoreCompare":
      return `${c.mode} score ${score(c.a, v)} ${c.op} ${score(c.b, v)}`;
    case "entity":
      return `${c.mode} entity ${
        existence ? renderExistence(c.sel, v) : renderArg(c.sel, v)
      }`;
    case "items":
      return `${c.mode} items entity ${renderArg(c.sel, v)} ${c.slot} ${itemPredicateArg(c.item, v)}`;
    case "block":
      return `${c.mode} block ${renderArg(c.pos, v)} ${renderValue(c.block, v)}`;
    case "itemsBlock":
      return `${c.mode} items block ${renderArg(c.pos, v)} ${c.slot} ${itemPredicateArg(c.item, v)}`;
    case "dimension":
      return `${c.mode} dimension ${c.dim.render()}`;
    case "entityData":
      return `${c.mode} data entity ${renderArg(c.sel, v)} ${c.path.render()}`;
    case "storageData":
      return `${c.mode} data storage ${c.id.render()} ${c.path.render()}`;
    case "blockData":
      return `${c.mode} data block ${renderArg(c.pos, v)} ${c.path.render()}`;
    case "predicate": {
      if (typeof c.id === "string") return `${c.mode} predicate ${c.id}`;
      if (!atLeast(v, "1.20.5")) unsupported("An inline predicate", "1.20.5", v);
      return `${c.mode} predicate ${toSnbt(predicateJson(c.id, v) as NbtInput, v)}`;
    }
    case "callFunction":
      return `${c.mode} function ${ns}:${c.fn.getName()}`;
    case "storeScore":
      return `store ${c.mode} score ${score(c.score, v)}`;
    case "storeEntity":
      return `store ${c.mode} entity ${renderArg(c.sel, v)} ${c.path.render()} ${c.type} ${c.scale}`;
    case "storeStorage":
      return `store ${c.mode} storage ${c.id.render()} ${c.path.render()} ${c.type} ${c.scale}`;
    case "storeBlock":
      return `store ${c.mode} block ${renderArg(c.pos, v)} ${c.path.render()} ${c.type} ${c.scale}`;
    case "storeBossbar":
      return `store ${c.mode} bossbar ${c.id.render()} ${c.field}`;
  }
}
