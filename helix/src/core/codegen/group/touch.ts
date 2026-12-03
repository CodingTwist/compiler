// What a line changes about entities, read from rendered text, so grouping can tell whether
// a shared selector would pick differently after it.
import type { Datapack } from "../../ir/datapack";
import { Effect, type LineInfo, type SharedClause } from "../../ir/line-info";
import { selectorsIn, splitTop, type Sel } from "../../report/cost/selectors";
import { plainType, tagLists, tagsOf, withNs } from "../infer-types";

/**
 * One change to entities of `type` (any type when unset).
 *
 * `what` is `tag:<name>`, `edits` (tags, team, name or player state), `exists` (kills),
 * `spawn` (with its tags in `spawned`, unknown when unset), a selector field (`pos`, `rot`,
 * `team`, `player`) or `any`.
 */
export interface Change {
  type?: string;
  what: string;
  spawned?: string[];
}

/** What a shared clause's selector reads. */
export interface Deps {
  type?: string;
  /** Every tag it tests, negated ones included. */
  tags: string[];
  /** The tags it requires. */
  need: string[];
  fields: Set<string>;
  /** It picks the executor, which a spawn can't become. */
  self: boolean;
}

type TypeOf = (tag: string) => string | undefined;

const FIELDS: Record<string, string> = {
  distance: "pos",
  x: "pos",
  y: "pos",
  z: "pos",
  dx: "pos",
  dy: "pos",
  dz: "pos",
  sort: "pos",
  x_rotation: "rot",
  y_rotation: "rot",
  team: "team",
  name: "name",
  gamemode: "player",
  level: "player",
  advancements: "player",
};

/** The entity type `s` can only pick, if known. */
function typeOf(selector: Sel | undefined, self: string | undefined, tagType: TypeOf) {
  if (!selector) return undefined;
  if (/@[apr]/.test(selector.kind)) return "minecraft:player";
  if (selector.args.some(([key]) => key === "type")) return plainType(selector);
  if (selector.kind === "@s" && self) return self;
  return tagsOf(selector).map(tagType).find(Boolean);
}

/** Whether `c` can change what `d` picks. */
export function conflicts(change: Change, deps: Deps): boolean {
  if (change.type && deps.type && change.type !== deps.type) return false;
  if (change.what === "any" || change.what === "exists") return true;
  if (change.what === "spawn")
    return (
      !deps.self && (!change.spawned || deps.need.every((type) => change.spawned!.includes(type)))
    );
  if (change.what === "edits")
    return (
      deps.tags.length > 0 ||
      ["team", "name", "player"].some((field) => deps.fields.has(field))
    );
  if (change.what.startsWith("tag:")) return deps.tags.includes(change.what.slice(4));
  return deps.fields.has(change.what);
}

/** What `clauses` read, with `@s` typed by the `as` before it. */
export function clauseDeps(clauses: SharedClause[], tagType: TypeOf): Deps[] {
  const out: Deps[] = [];
  let executor: string | undefined;
  for (const clause of clauses) {
    if (clause.kind === "pure") continue;
    const sels = selectorsIn(clause.text);
    // `on <relation>`: who it reaches only changes with riding, moves and kills.
    if (!sels.length)
      out.push({
        tags: [],
        need: [],
        fields: new Set(["pos", "rot"]),
        self: true,
      });
    for (const selector of sels) {
      const type = typeOf(selector, executor, tagType);
      const self = selector.kind === "@s";
      out.push({
        type,
        tags: selector.args
          .filter(([key]) => key === "tag")
          .map(([, value]) => value.replace(/^!/, "")),
        need: tagsOf(selector),
        // The picked entity's place counts too, for `at`, `positioned as` and `rotated as`.
        fields: new Set([
          "pos",
          "rot",
          ...selector.args.flatMap(([key]) => FIELDS[key] ?? []),
        ]),
        self,
      });
      if (clause.text.startsWith("as ")) executor = type;
    }
    if (clause.text.startsWith("on ")) executor = undefined;
  }
  return out;
}

const words = (text: string) => splitTop(text, " ").filter(Boolean);
const NOTHING = new Set(
  "scoreboard tellraw title say msg tell w me teammsg tm particle playsound stopsound schedule function return clear item enchant forceload gamerule time weather worldborder bossbar difficulty random trigger".split(
    " ",
  ),
);

/** A rendered line's own changes, and the `@s` type its calls run with. */
export function lineChanges(
  text: string,
  info: LineInfo,
  self: string | undefined,
  tagType: TypeOf,
): { changes: Change[]; self: string | undefined } {
  if (text.startsWith("$"))
    return { changes: [{ what: "any" }], self: undefined };
  if (info.comment) return { changes: [], self };
  const changes: Change[] = [];
  const typeAt = (word: string | undefined) =>
    typeOf(selectorsIn(word ?? "@s")[0], self, tagType);
  let rest = words(text);
  while (rest[0] === "execute") {
    const run = rest.indexOf("run");
    const clauses = run < 0 ? rest.slice(1) : rest.slice(1, run);
    clauses.forEach((x, i) => {
      const prev = clauses[i - 1];
      if (x === "as" && prev !== "positioned" && prev !== "rotated")
        self = typeAt(clauses[i + 1]);
      else if (x === "on") self = undefined;
      else if (x === "summon" && prev !== "store") {
        self = withNs(clauses[i + 1]);
        changes.push({ type: self, what: "spawn", spawned: [] });
      } else if (x === "store" && clauses[i + 2] === "entity")
        changes.push({ type: typeAt(clauses[i + 3]), what: "any" });
    });
    rest = run < 0 ? [] : rest.slice(run + 1);
  }
  // Commands that touch nothing (or only blocks) need no reading.
  if (info.effect === Effect.NONE || info.placed || !rest.length)
    return { changes, self };
  const fallback = info.effect === Effect.MOVES ? "any" : "edits";
  changes.push(...command(rest, typeAt, text, fallback));
  return { changes, self };
}

/** What the command `w` (split into words) changes. */
function command(
  parts: string[],
  typeAt: (word: string | undefined) => string | undefined,
  text: string,
  fallback: string,
): Change[] {
  const [name, first, second, third] = parts;
  const item = { type: "minecraft:item", what: "spawn", spawned: [] };
  switch (name) {
    case "tag":
      return second === "add" || second === "remove"
        ? [{ type: typeAt(first), what: `tag:${third}` }]
        : [];
    case "effect":
      return first === "give" && /instant_damage/.test(third)
        ? [{ type: typeAt(second), what: "exists" }]
        : [];
    case "kill":
    case "damage":
      return [{ type: typeAt(first), what: "exists" }];
    case "summon":
      // Passengers can be any type, with any tags.
      return text.split("Tags:[").length > 2 || /Passengers/.test(text)
        ? [{ what: "spawn" }]
        : [{ type: withNs(first), what: "spawn", spawned: tagLists(text) }];
    case "tp":
    case "teleport": {
      const type = parts.length > 2 && !/^[~^\d-]/.test(first) ? typeAt(first) : typeAt("@s");
      return [
        { type, what: "pos" },
        { type, what: "rot" },
      ];
    }
    case "rotate":
      return [{ type: typeAt(first), what: "rot" }];
    case "ride":
    case "attribute":
      return [{ type: typeAt(first), what: "pos" }];
    case "spreadplayers":
      return [{ what: "pos" }];
    case "team":
      return [
        {
          type: first === "join" ? typeAt(third) : first === "leave" ? typeAt(second) : undefined,
          what: "team",
        },
      ];
    case "advancement":
    case "xp":
    case "experience":
    case "gamemode":
    case "recipe":
      return [{ type: "minecraft:player", what: "player" }];
    case "give":
    case "loot":
      return [item];
    case "setblock":
    case "fill":
    case "clone":
      return / destroy\b/.test(text) ? [item] : [];
    case "data":
      return /^(merge|modify|remove)$/.test(first) && second === "entity"
        ? [{ type: typeAt(third), what: fallback }]
        : [];
  }
  return NOTHING.has(name) ? [] : [{ what: fallback }];
}

/** Returns what a line changes, following the functions it calls. */
export function touches(dp: Datapack, tagType: TypeOf) {
  const own = new Map<
    string,
    { changes: Change[]; calls: [string, string | undefined][] }
  >();

  /** A function's own changes and calls, run with `@s` of type `self`. */
  const read = (name: string, self: string | undefined) => {
    const key = `${name}|${self}`;
    if (own.has(key)) return own.get(key);
    const infos = dp.lineInfo.get(name);
    const text = dp.files.get(name);
    if (!infos || text === undefined) return undefined;
    const lines = text ? text.split("\n") : [];
    const out = {
      changes: [] as Change[],
      calls: [] as [string, string | undefined][],
    };
    infos.forEach((info, i) => {
      const parsed = lineChanges(lines[i] ?? "", info, self, tagType);
      out.changes.push(...parsed.changes);
      for (const call of info.calls) out.calls.push([call, parsed.self]);
    });
    own.set(key, out);
    return out;
  };

  return (text: string, info: LineInfo): Change[] => {
    const parsed = lineChanges(text, info, undefined, tagType);
    const changes = [...parsed.changes];
    const seen = new Set<string>();
    const stack: [string, string | undefined][] = info.calls.map((call) => [
      call,
      parsed.self,
    ]);
    while (stack.length) {
      const [name, self] = stack.pop()!;
      const key = `${name}|${self}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const callee = read(name, self);
      // A call we can't read might do anything.
      if (!callee) return [{ what: "any" }];
      changes.push(...callee.changes);
      stack.push(...callee.calls);
    }
    return changes;
  };
}

export type TouchOf = ReturnType<typeof touches>;
