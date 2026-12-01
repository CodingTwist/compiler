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

export function data(sim: Sim, t: string[], src: SimSource): number {
  const verb = t[1];
  const root = dataTarget(sim, t[2], t[3], src);
  if (verb === "merge") {
    const value = parseSnbt(t[4]) as Compound;
    mergeInto(root, value);
    // Tags live in their own set, as `summon` reads them.
    if (t[2] === "entity" && Array.isArray(value.Tags)) {
      const tags = one(sim, t[3], src).tags;
      tags.clear();
      for (const tag of value.Tags as string[]) tags.add(tag);
    }
    return 1;
  }
  if (verb === "get") {
    const v = t[4] === undefined ? root : getPath(root, t[4]);
    if (v === undefined) fail(`no data at ${t[4]}`);
    if (typeof v === "string" || Array.isArray(v)) return v.length;
    if (typeof v !== "number") return 1;
    return Math.floor(v * (t[5] === undefined ? 1 : +t[5]));
  }
  if (verb === "remove")
    return removePath(root, t[4]) || fail(`no data at ${t[4]}`);
  if (verb !== "modify") throw new Error(`unsupported: ${t.join(" ")}`);

  const [path, mode] = [t[4], t[5]];
  let value: Tag | undefined;
  if (t[6] === "value") value = parseSnbt(t.slice(7).join(" "));
  else if (t[6] === "from")
    value =
      getPath(dataTarget(sim, t[7], t[8], src), t[9] ?? "{}") ??
      fail(`no data at ${t[9]}`);
  else if (t[6] === "string") {
    const text = getPath(dataTarget(sim, t[7], t[8], src), t[9] ?? "{}");
    if (typeof text !== "string") return fail(`no string at ${t[9]}`);
    value = text.slice(
      t[10] === undefined ? 0 : +t[10],
      t[11] === undefined ? undefined : +t[11],
    );
  } else throw new Error(`unsupported: ${t.join(" ")}`);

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
  } else throw new Error(`unsupported: ${t.join(" ")}`);
  return 1;
}
