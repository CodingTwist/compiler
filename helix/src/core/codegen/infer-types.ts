// Adds `type=` to untyped `@e`/`@n` selectors whose tags the pack only ever gives one entity type.
import type { Datapack } from "../ir/datapack";
import { hasArg, selectorsIn, type Sel } from "../report/cost/selectors";

export const withNs = (t: string) => (t.includes(":") ? t : `minecraft:${t}`);
export const tagsOf = (s: Sel) =>
  s.args
    .filter(([k, v]) => k === "tag" && v && !v.startsWith("!"))
    .map(([, v]) => v);
const unquote = (s: string) => s.trim().replace(/^"(.*)"$/, "$1");
export const tagLists = (line: string) =>
  [...line.matchAll(/Tags:\[([^\]]*)\]/g)].flatMap((m) =>
    m[1].split(",").map(unquote).filter(Boolean),
  );

/** The one plain `type=` of a selector, if it has exactly that. */
export function plainType(s: Sel): string | undefined {
  const types = s.args.filter(([k]) => k === "type").map(([, v]) => v);
  return types.length === 1 && !/^[!#]/.test(types[0])
    ? withNs(types[0])
    : undefined;
}

/**
 * Returns the one entity type the pack ever gives `tag`, if there is one.
 *
 * A tag resolves when the pack's typed selectors, summons and `tag ... add` only ever pair it with
 * one type. Entities tagged outside the pack (world save, structures, other packs) must be that
 * type too.
 */
export function tagTypes(dp: Datapack): (tag: string) => string | undefined {
  const none = () => undefined;
  const seen = new Map<string, Set<string>>();
  const unsure = new Set<string>();
  const see = (tag: string, type: string | undefined) => {
    if (!type) return void unsure.add(tag);
    if (!seen.has(tag)) seen.set(tag, new Set());
    seen.get(tag)!.add(type);
  };

  for (const text of dp.files.values()) {
    for (const line of text.split("\n")) {
      // A macro can name any tag, so nothing is safe to infer.
      if (line.startsWith("$") && /\btag \S.* add |Tags/.test(line))
        return none;
      if (
        /\bdata (merge|modify) entity\b.*Tags/.test(line) &&
        / from /.test(line)
      )
        return none;

      for (const s of selectorsIn(line)) {
        if (!hasArg(s, "type")) continue;
        for (const t of tagsOf(s)) see(t, plainType(s));
      }
      const summon = /(?:^|\brun )summon (\S+)/.exec(line);
      const listed = tagLists(line);
      const one = summon && line.split("Tags:[").length === 2;
      for (const t of listed) see(t, one ? withNs(summon[1]) : undefined);
      if (/\bdata (merge|modify) entity\b.*Tags/.test(line))
        for (const m of line.matchAll(/"([^"]*)"/g)) unsure.add(m[1]);
      const add = /(?:^|\brun )tag (.+) add (\S+)$/.exec(line);
      if (add) {
        const sel = selectorsIn(add[1])[0];
        see(add[2], sel && plainType(sel));
      }
    }
  }

  return (tag) =>
    !unsure.has(tag) && seen.get(tag)?.size === 1
      ? [...seen.get(tag)!][0]
      : undefined;
}

/**
 * Adds `type=X` to each `@e`/`@n` selector without one when the tags it requires resolve to X
 * (see {@link tagTypes}). Turn this off with `optimize: { inferTypes: false }`.
 */
export function inferSelectorTypes(dp: Datapack): void {
  const resolve = tagTypes(dp);
  for (const [name, text] of dp.files) {
    const lines = text.split("\n").map((line) => {
      for (const s of selectorsIn(line).reverse()) {
        if (!/@[en]/.test(s.kind) || hasArg(s, "type")) continue;
        // Every tag must hold, so one tag that resolves is enough.
        const types = new Set(tagsOf(s).map(resolve).filter(Boolean));
        const [type] = types;
        if (types.size !== 1) continue;
        line = `${line.slice(0, s.end - 1)},type=${type}${line.slice(s.end - 1)}`;
      }
      return line;
    });
    dp.files.set(name, lines.join("\n"));
  }
}
