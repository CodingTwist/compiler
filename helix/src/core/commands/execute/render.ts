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
export function shared(part: Clause, text: string): SharedClause | undefined {
  switch (part.kind) {
    case "as":
    case "at":
    case "positionedAs":
    case "rotatedAs":
    case "facingEntity": {
      const moves = part.kind === "at" || part.kind === "positionedAs";
      const selectorPart = selectorClause(text, part.sel.build(), part.kind === "as", moves);
      return selectorPart && moves ? { ...selectorPart, relocates: true } : selectorPart;
    }
    case "on":
      // Only a move, dismount or kill changes who rides `@s`.
      return part.relation === Relation.PASSENGERS
        ? { text, kind: "self", scans: false, forks: true }
        : { text, kind: "other", scans: false, forks: false };
    case "positioned":
      return isRelativePos(part.pos)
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
      const sel = part.sel.build();
      return part.mode === "if" && sel.base === SelectorBase.SELF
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
 * Whether `part` keeps a line where it runs and writes nothing, so a line built from such
 * clauses can be `placed`.
 */
export function staysPlaced(part: Clause): boolean {
  switch (part.kind) {
    case "positioned":
    case "block":
    case "itemsBlock":
    case "blockData":
      return isRelativePos(part.pos);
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
export function effect(part: Clause): Effect {
  if (part.kind === "summon") return Effect.EDITS;
  return part.kind === "storeEntity" ? entityWriteEffect(part.path) : Effect.NONE;
}

function score(target: Score, version: VersionProfile): string {
  return `${renderArg(target.target, version)} ${target.objective.objective}`;
}

/** The command text of `c`. `existence` lets entity tests stop at the first match. */
export function clause(
  part: Clause,
  version: VersionProfile,
  ns: string,
  existence: boolean,
): string {
  switch (part.kind) {
    case "as":
      return `as ${renderArg(part.sel, version)}`;
    case "at":
      return `at ${renderArg(part.sel, version)}`;
    case "in":
      return `in ${part.dim.render()}`;
    case "positioned":
      return `positioned ${renderArg(part.pos, version)}`;
    case "positionedAs":
      return `positioned as ${renderArg(part.sel, version)}`;
    case "positionedOver":
      return `positioned over ${part.heightmap}`;
    case "rotated":
      return `rotated ${renderArg(part.rot, version)}`;
    case "rotatedAs":
      return `rotated as ${renderArg(part.sel, version)}`;
    case "facing":
      return `facing ${renderArg(part.pos, version)}`;
    case "facingEntity":
      return `facing entity ${renderArg(part.sel, version)} ${part.anchor}`;
    case "anchored":
      return `anchored ${part.anchor}`;
    case "on":
      return `on ${part.relation}`;
    case "align":
      return `align ${part.axes}`;
    case "summon":
      return `summon ${renderArg(part.entity, version)}`;
    case "scoreMatches":
      return `${part.mode} score ${score(part.score, version)} matches ${part.range}`;
    case "scoreCompare":
      return `${part.mode} score ${score(part.a, version)} ${part.op} ${score(part.b, version)}`;
    case "entity":
      return `${part.mode} entity ${
        existence ? renderExistence(part.sel, version) : renderArg(part.sel, version)
      }`;
    case "items":
      return `${part.mode} items entity ${renderArg(part.sel, version)} ${part.slot} ${itemPredicateArg(part.item, version)}`;
    case "block":
      return `${part.mode} block ${renderArg(part.pos, version)} ${renderValue(part.block, version)}`;
    case "itemsBlock":
      return `${part.mode} items block ${renderArg(part.pos, version)} ${part.slot} ${itemPredicateArg(part.item, version)}`;
    case "dimension":
      return `${part.mode} dimension ${part.dim.render()}`;
    case "entityData":
      return `${part.mode} data entity ${renderArg(part.sel, version)} ${renderArg(part.path, version)}`;
    case "storageData":
      return `${part.mode} data storage ${part.id.render()} ${renderArg(part.path, version)}`;
    case "blockData":
      return `${part.mode} data block ${renderArg(part.pos, version)} ${renderArg(part.path, version)}`;
    case "predicate": {
      if (typeof part.id === "string") return `${part.mode} predicate ${part.id}`;
      if (!atLeast(version, "1.20.5")) unsupported("An inline predicate", "1.20.5", version);
      return `${part.mode} predicate ${toSnbt(predicateJson(part.id, version) as NbtInput, version)}`;
    }
    case "callFunction":
      return `${part.mode} function ${ns}:${part.fn.getName()}`;
    case "storeScore":
      return `store ${part.mode} score ${score(part.score, version)}`;
    case "storeEntity":
      return `store ${part.mode} entity ${renderArg(part.sel, version)} ${renderArg(part.path, version)} ${part.type} ${part.scale}`;
    case "storeStorage":
      return `store ${part.mode} storage ${part.id.render()} ${renderArg(part.path, version)} ${part.type} ${part.scale}`;
    case "storeBlock":
      return `store ${part.mode} block ${renderArg(part.pos, version)} ${renderArg(part.path, version)} ${part.type} ${part.scale}`;
    case "storeBossbar":
      return `store ${part.mode} bossbar ${part.id.render()} ${part.field}`;
  }
}
