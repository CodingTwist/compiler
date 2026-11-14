// Builds the admin item menu: `/function <ns>:items` opens a dialog of groups and tags, each a
// page of buttons that give its items.
import { Dialog, DialogDef, click, text } from "helix";
import type { Datapack, FunctionRef, TextLike } from "helix";
import { declOf } from "./state";
import type { ItemParts, Rarity } from "./types";
import { RARITY_COLOR } from "./register";

/** One give button. */
interface Entry {
  label: TextLike;
  rarity?: Rarity;
  give: FunctionRef;
}

const title = (name: string) => name.replace(/(^|_)(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Each item's give buttons, one per variant when it has them. */
function entriesOf(meta: { name: string; rarity?: Rarity; variants?: object }, parts: ItemParts): Entry[] {
  const keys = Object.keys(meta.variants ?? {});
  const items = keys.length ? keys.map((k) => parts.variant(k)) : [parts];
  return items.map((p) => ({ label: (p.item.displayName() as TextLike) ?? title(meta.name), rarity: meta.rarity, give: p.give }));
}

/**
 * Builds `items` and its pages from every item in the build that isn't `menu: false`.
 *
 * Does nothing before 1.21.6, which has no dialogs.
 */
export function buildItemMenu(dp: Datapack, parts: ReadonlyMap<unknown, ItemParts>): void {
  if (!dp.version.allRegistries.has("dialog")) return;
  const pages = new Map<string, Entry[]>();
  const add = (page: string, e: Entry[]) => pages.set(page, [...(pages.get(page) ?? []), ...e]);
  const groups = new Set<string>();
  for (const [cls, p] of parts) {
    const meta = declOf(cls)!.meta;
    if (meta.menu === false) continue;
    const entries = entriesOf(meta, p);
    const group = meta.group ?? "Other";
    groups.add(group);
    add(group, entries);
    for (const tag of meta.tags ?? []) add(`#${tag}`, entries);
  }
  if (!pages.size) return;
  // Groups first, then tags, each by name.
  const order = [...pages.keys()].sort((a, b) => Number(!groups.has(a)) - Number(!groups.has(b)) || a.localeCompare(b));
  const home = Dialog(`${dp.name}:items`);
  const back = { label: "Back", action: click.dialog(home) };
  // ponytail: a page doesn't split; dialogs scroll, so split a group if one passes ~60 items.
  const opens = order.map((name) => {
    const entries = pages.get(name)!;
    const page = dp.dialog(
      `items/${groups.has(name) ? "" : "tag_"}${slug(name)}`,
      DialogDef.of("multi_action", {
        title: name,
        columns: 3,
        exitAction: back,
        actions: entries.map((e) => ({
          label: e.label,
          action: click.function(e.give),
          ...(e.rarity && { tooltip: text(title(e.rarity)).color(RARITY_COLOR[e.rarity]) }),
        })),
      }),
    );
    return { label: `${name} (${entries.length})`, action: click.dialog(page) };
  });
  dp.dialog("items", DialogDef.of("multi_action", { title: "Items", columns: 2, actions: opens }));
  dp.public("items").build((ctx) => ctx.dialog().show(ctx.self, home));
}
