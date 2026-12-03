// `leaky-item`: a given item carries pack data on a base vanilla still reacts to.
import type { ItemUse, VersionProfile } from "../../../../versions/profile";
import type { LineCheck } from "./types";

const WHAT: Record<ItemUse, string> = {
  place: "places as a block, losing its data",
  eat: "can be eaten",
  craft: "goes into vanilla recipes as a plain one",
};

/**
 * Flags `give` stacks that have `custom_data` on a base with vanilla uses, once per base in `seen`.
 *
 * Only `give`, since items set into slots are often menu parts no player keeps.
 */
export function leakyItem(
  { line, i, add }: LineCheck,
  version: VersionProfile,
  seen: Set<string>,
): void {
  const stack =
    /(?:^|\brun )give \S+ ([a-z0-9_.-]+:[a-z0-9_./-]+)\[([^\]]*)/.exec(line);
  if (!stack || !/\bcustom_data=/.test(stack[2])) return;
  const uses = version.itemUses.get(stack[1]);
  if (!uses?.length || seen.has(stack[1])) return;
  seen.add(stack[1]);
  add(
    "leaky-item",
    line,
    i,
    `${stack[1]} ${uses.map((use) => WHAT[use]).join(", ")}; use a base with no vanilla uses`,
  );
}
