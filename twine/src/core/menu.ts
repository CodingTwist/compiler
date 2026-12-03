// Builds an admin menu dialog: `/function <ns>:<id>` opens a home page of groups and tags, each a
// page of buttons that run a function. The item and mob menus are built on it.
import { Dialog, DialogDef, click } from "@helix-mc/helix";
import type { Datapack, FunctionRef, TextLike } from "@helix-mc/helix";

/** One button, and the pages it shows on. */
export interface MenuEntry {
  label: TextLike;
  tooltip?: TextLike;
  run: FunctionRef;
  /** Its page. Defaults to "Other". */
  group?: string;
  /** More pages it shows on, one per tag. */
  tags?: string[];
}

/** `my_mob` as `My Mob`. */
export const titleCase = (name: string) =>
  name.replace(/(^|_)(\w)/g, (_, sep, letter) => (sep ? " " : "") + letter.toUpperCase());
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/**
 * Builds the `id` dialog, its pages under `id/`, and the public `id` function that opens it.
 *
 * Does nothing before 1.21.6, which has no dialogs, or with no entries.
 */
export function buildMenu(
  dp: Datapack,
  id: string,
  title: string,
  entries: MenuEntry[],
): void {
  if (!dp.version.allRegistries.has("dialog") || !entries.length) return;
  const pages = new Map<string, MenuEntry[]>();
  const add = (page: string, entry: MenuEntry) =>
    pages.set(page, [...(pages.get(page) ?? []), entry]);
  const groups = new Set<string>();
  for (const entry of entries) {
    const group = entry.group ?? "Other";
    groups.add(group);
    add(group, entry);
    for (const tag of entry.tags ?? []) add(`#${tag}`, entry);
  }
  // Groups first, then tags, each by name.
  const order = [...pages.keys()].sort(
    (left, right) =>
      Number(!groups.has(left)) - Number(!groups.has(right)) || left.localeCompare(right),
  );
  const home = Dialog(`${dp.name}:${id}`);
  const back = { label: "Back", action: click.dialog(home) };
  // ponytail: a page doesn't split; dialogs scroll, so split a group if one passes ~60 entries.
  const opens = order.map((name) => {
    const list = pages.get(name)!;
    const page = dp.dialog(
      `${id}/${groups.has(name) ? "" : "tag_"}${slug(name)}`,
      DialogDef.of("multi_action", {
        title: name,
        columns: 3,
        exitAction: back,
        actions: list.map((entry) => ({
          label: entry.label,
          action: click.function(entry.run),
          ...(entry.tooltip !== undefined && { tooltip: entry.tooltip }),
        })),
      }),
    );
    return { label: `${name} (${list.length})`, action: click.dialog(page) };
  });
  dp.dialog(
    id,
    DialogDef.of("multi_action", { title, columns: 2, actions: opens }),
  );
  dp.public(id).build((asPlayer) => asPlayer.self.showDialog(home));
}
