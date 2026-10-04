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
function typeOf(s: Sel | undefined, self: string | undefined, tagType: TypeOf) {
  if (!s) return undefined;
  if (/@[apr]/.test(s.kind)) return "minecraft:player";
  if (s.args.some(([k]) => k === "type")) return plainType(s);
  if (s.kind === "@s" && self) return self;
  return tagsOf(s).map(tagType).find(Boolean);
}

/** Whether `c` can change what `d` picks. */
export function conflicts(c: Change, d: Deps): boolean {
  if (c.type && d.type && c.type !== d.type) return false;
  if (c.what === "any" || c.what === "exists") return true;
  if (c.what === "spawn")
    return (
      !d.self && (!c.spawned || d.need.every((t) => c.spawned!.includes(t)))
    );
  if (c.what === "edits")
    return (
      d.tags.length > 0 ||
      ["team", "name", "player"].some((f) => d.fields.has(f))
    );
  if (c.what.startsWith("tag:")) return d.tags.includes(c.what.slice(4));
  return d.fields.has(c.what);
}

/** What `clauses` read, with `@s` typed by the `as` before it. */
export function clauseDeps(clauses: SharedClause[], tagType: TypeOf): Deps[] {
  const out: Deps[] = [];
  let executor: string | undefined;
  for (const c of clauses) {
    if (c.kind === "pure") continue;
    const sels = selectorsIn(c.text);
    // `on <relation>`: who it reaches only changes with riding, moves and kills.
    if (!sels.length)
      out.push({
        tags: [],
        need: [],
        fields: new Set(["pos", "rot"]),
        self: true,
      });
    for (const s of sels) {
      const type = typeOf(s, executor, tagType);
      const self = s.kind === "@s";
      out.push({
        type,
        tags: s.args
          .filter(([k]) => k === "tag")
          .map(([, v]) => v.replace(/^!/, "")),
        need: tagsOf(s),
        // The picked entity's place counts too, for `at`, `positioned as` and `rotated as`.
        fields: new Set([
          "pos",
          "rot",
          ...s.args.flatMap(([k]) => FIELDS[k] ?? []),
        ]),
        self,
      });
      if (c.text.startsWith("as ")) executor = type;
    }
    if (c.text.startsWith("on ")) executor = undefined;
  }
  return out;
}

const words = (s: string) => splitTop(s, " ").filter(Boolean);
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
  const t = (w: string | undefined) =>
    typeOf(selectorsIn(w ?? "@s")[0], self, tagType);
  let w = words(text);
  while (w[0] === "execute") {
    const run = w.indexOf("run");
    const clauses = run < 0 ? w.slice(1) : w.slice(1, run);
    clauses.forEach((x, i) => {
      const prev = clauses[i - 1];
      if (x === "as" && prev !== "positioned" && prev !== "rotated")
        self = t(clauses[i + 1]);
      else if (x === "on") self = undefined;
      else if (x === "summon" && prev !== "store") {
        self = withNs(clauses[i + 1]);
        changes.push({ type: self, what: "spawn", spawned: [] });
      } else if (x === "store" && clauses[i + 2] === "entity")
        changes.push({ type: t(clauses[i + 3]), what: "any" });
    });
    w = run < 0 ? [] : w.slice(run + 1);
  }
  // Commands that touch nothing (or only blocks) need no reading.
  if (info.effect === Effect.NONE || info.placed || !w.length)
    return { changes, self };
  const fallback = info.effect === Effect.MOVES ? "any" : "edits";
  changes.push(...command(w, t, text, fallback));
  return { changes, self };
}

/** What the command `w` (split into words) changes. */
function command(
  w: string[],
  t: (w: string | undefined) => string | undefined,
  text: string,
  fallback: string,
): Change[] {
  const [name, a, b, c] = w;
  const item = { type: "minecraft:item", what: "spawn", spawned: [] };
  switch (name) {
    case "tag":
      return b === "add" || b === "remove"
        ? [{ type: t(a), what: `tag:${c}` }]
        : [];
    case "effect":
      return a === "give" && /instant_damage/.test(c)
        ? [{ type: t(b), what: "exists" }]
        : [];
    case "kill":
    case "damage":
      return [{ type: t(a), what: "exists" }];
    case "summon":
      // Passengers can be any type, with any tags.
      return text.split("Tags:[").length > 2 || /Passengers/.test(text)
        ? [{ what: "spawn" }]
        : [{ type: withNs(a), what: "spawn", spawned: tagLists(text) }];
    case "tp":
    case "teleport": {
      const type = w.length > 2 && !/^[~^\d-]/.test(a) ? t(a) : t("@s");
      return [
        { type, what: "pos" },
        { type, what: "rot" },
      ];
    }
    case "rotate":
      return [{ type: t(a), what: "rot" }];
    case "ride":
    case "attribute":
      return [{ type: t(a), what: "pos" }];
    case "spreadplayers":
      return [{ what: "pos" }];
    case "team":
      return [
        {
          type: a === "join" ? t(c) : a === "leave" ? t(b) : undefined,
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
      return /^(merge|modify|remove)$/.test(a) && b === "entity"
        ? [{ type: t(c), what: fallback }]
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
      const r = lineChanges(lines[i] ?? "", info, self, tagType);
      out.changes.push(...r.changes);
      for (const c of info.calls) out.calls.push([c, r.self]);
    });
    own.set(key, out);
    return out;
  };

  return (text: string, info: LineInfo): Change[] => {
    const r = lineChanges(text, info, undefined, tagType);
    const changes = [...r.changes];
    const seen = new Set<string>();
    const stack: [string, string | undefined][] = info.calls.map((c) => [
      c,
      r.self,
    ]);
    while (stack.length) {
      const [name, self] = stack.pop()!;
      const key = `${name}|${self}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const f = read(name, self);
      // A call we can't read might do anything.
      if (!f) return [{ what: "any" }];
      changes.push(...f.changes);
      stack.push(...f.calls);
    }
    return changes;
  };
}

export type TouchOf = ReturnType<typeof touches>;
