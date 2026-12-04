// The `data` command: reading and writing storage and entity NBT.
import { CommandError } from "./compute";
import { one } from "./commands";
import {
  getPath,
  mergeInto,
  parseSnbt,
  removePath,
  setPath,
  type Compound,
  type Tag,
} from "./nbt";
import type { Sim } from "./sim";
import type { SimSource } from "./types";

const fail = (why: string): never => {
  throw new CommandError(why);
};

/** The compound a `storage <id>` / `entity <target>` pair names. */
export function dataTarget(
  sim: Sim,
  kind: string,
  target: string,
  src: SimSource,
): Compound {
  if (kind === "storage") return sim.storage(target);
  if (kind === "entity") return one(sim, target, src).nbt;
  throw new Error(`unsupported data target ${kind}`);
}

export function data(sim: Sim, words: string[], src: SimSource): number {
  const verb = words[1];
  const root = dataTarget(sim, words[2], words[3], src);
  if (verb === "merge") {
    const value = parseSnbt(words[4]) as Compound;
    mergeInto(root, value);
    // Tags live in their own set, as `summon` reads them.
    if (words[2] === "entity" && Array.isArray(value.Tags)) {
      const tags = one(sim, words[3], src).tags;
      tags.clear();
      for (const tag of value.Tags as string[]) tags.add(tag);
    }
    return 1;
  }
  if (verb === "get") {
    const tag = words[4] === undefined ? root : getPath(root, words[4]);
    if (tag === undefined) fail(`no data at ${words[4]}`);
    if (typeof tag === "string" || Array.isArray(tag)) return tag.length;
    if (typeof tag !== "number") return 1;
    return Math.floor(tag * (words[5] === undefined ? 1 : +words[5]));
  }
  if (verb === "remove")
    return removePath(root, words[4]) || fail(`no data at ${words[4]}`);
  if (verb !== "modify") throw new Error(`unsupported: ${words.join(" ")}`);

  const [path, mode] = [words[4], words[5]];
  let value: Tag | undefined;
  if (words[6] === "value") value = parseSnbt(words.slice(7).join(" "));
  else if (words[6] === "from")
    value =
      getPath(dataTarget(sim, words[7], words[8], src), words[9] ?? "{}") ??
      fail(`no data at ${words[9]}`);
  else if (words[6] === "string") {
    const found = getPath(dataTarget(sim, words[7], words[8], src), words[9] ?? "{}");
    // The game turns a number into its SNBT. Numbers aren't typed here, so this is an int's text;
    // a float or byte would get a suffix in game.
    const text = typeof found === "number" ? String(found) : found;
    if (typeof text !== "string") return fail(`no string at ${words[9]}`);
    value = text.slice(
      words[10] === undefined ? 0 : +words[10],
      words[11] === undefined ? undefined : +words[11],
    );
  } else throw new Error(`unsupported: ${words.join(" ")}`);

  if (mode === "set") setPath(root, path, structuredClone(value));
  else if (mode === "merge") {
    const dest =
      path === "{}" ? root : (getPath(root, path) as Compound | undefined);
    if (dest === undefined) setPath(root, path, structuredClone(value));
    else mergeInto(dest, value as Compound);
  } else if (mode === "append" || mode === "prepend") {
    let list = getPath(root, path);
    // A missing path becomes a new list, as in game.
    if (list === undefined) setPath(root, path, (list = []));
    if (!Array.isArray(list)) return fail(`${path} is not a list`);
    if (mode === "append") list.push(structuredClone(value));
    else list.unshift(structuredClone(value));
  } else throw new Error(`unsupported: ${words.join(" ")}`);
  return 1;
}
