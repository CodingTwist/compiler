// Build-time check that an inline loot value only reads params its command context provides.
//
// From 26.4 the game refuses to load a whole function when an inline item modifier or
// `/compute` provider reads a param its command doesn't give. Only 26.4+ command trees name
// an argument's context, so older targets are never checked.
import type { VersionProfile } from "../../../../versions/profile";
import { COMMAND_CONTEXTS, type CommandContext } from "./contexts";
import {
  CONDITION_PARAMS,
  ELEMENT_PARAMS,
  type LootParam,
  type Rule,
} from "./params";

type Obj = Record<string, unknown>;
type Table = Readonly<Record<string, Rule | undefined>>;

const isObj = (x: unknown): x is Obj =>
  !!x && typeof x === "object" && !Array.isArray(x);
const idOf = (json: Obj) =>
  typeof json.type === "string" ? json.type.replace(/^minecraft:/, "") : "";

function paramsOf(table: Table, json: Obj): readonly LootParam[] {
  const entry = table[idOf(json)];
  return typeof entry === "function" ? entry(json) : (entry ?? []);
}

/** A condition's fixed value given `allowed` params, or undefined when it depends on the game. */
function fold(cond: unknown, allowed: Set<LootParam>): boolean | undefined {
  if (!isObj(cond)) return undefined; // a predicate id
  const terms = () =>
    (Array.isArray(cond.terms) ? cond.terms : []).map((term) => fold(term, allowed));
  switch (idOf(cond)) {
    case "inverted": {
      const folded = fold(cond.term, allowed);
      return folded === undefined ? undefined : !folded;
    }
    case "all_of": {
      const vs = terms();
      return vs.includes(false)
        ? false
        : vs.every((folded) => folded === true)
          ? true
          : undefined;
    }
    case "any_of": {
      const vs = terms();
      return vs.includes(true)
        ? true
        : vs.every((folded) => folded === false)
          ? false
          : undefined;
    }
    case "survives_explosion":
      return allowed.has("explosion_radius") ? undefined : true;
  }
  return paramsOf(CONDITION_PARAMS, cond).every((param) => allowed.has(param))
    ? undefined
    : false;
}

/** The first element in `x` that reads a param outside `allowed`, skipping what the game skips. */
function missing(
  x: unknown,
  allowed: Set<LootParam>,
): { element: string; param: LootParam } | undefined {
  if (Array.isArray(x)) {
    for (const item of x) {
      const gap = missing(item, allowed);
      if (gap) return gap;
    }
    return undefined;
  }
  if (!isObj(x)) return undefined;
  const cond = "condition" in x ? fold(x.condition, allowed) : undefined;
  if (idOf(x) === "conditional")
    return (
      (cond !== false ? missing(x.on_true, allowed) : undefined) ??
      (cond !== true ? missing(x.on_false, allowed) : undefined)
    );
  // An element behind a condition that can never pass is skipped; conditions themselves never fail.
  if (cond === false) return undefined;
  const param = paramsOf(ELEMENT_PARAMS, x).find((needed) => !allowed.has(needed));
  if (param) return { element: idOf(x), param };
  return missing(
    Object.entries(x)
      .filter(([key]) => key !== "condition")
      .map(([, value]) => value),
    allowed,
  );
}

/**
 * Throws if loot JSON `json` reads a param the command context `context` doesn't provide.
 *
 * Contexts other than the command ones (an inline loot table's `chest`, ...) aren't checked.
 */
export function checkLootContext(
  json: unknown,
  context: string,
  version: VersionProfile,
): void {
  if (!(context in COMMAND_CONTEXTS)) return;
  const gap = missing(json, new Set(COMMAND_CONTEXTS[context as CommandContext]));
  if (gap)
    throw new Error(
      `"${gap.element}" reads the loot-context param "${gap.param}", which ${context} doesn't ` +
        `provide on Minecraft ${version.id}; the game would refuse to load the whole function.`,
    );
}
