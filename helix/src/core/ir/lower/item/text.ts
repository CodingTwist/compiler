// Item text (names, lore, book pages) in each form a version or use needs.
import type { NbtInput } from "../../../values/nbt";
import type { TextComponent } from "../../../values/item/state";
import { textJson as tellrawJson } from "../text-json";
import { TellrawPart } from "../../../frontend/nodes/tellraw_part";
import type { VersionProfile } from "../../../../versions/profile";
import { atLeast } from "../since";

/** Normalize every form to a text-component object. */
export function textObj(value: TextComponent): Record<string, unknown> {
  if (typeof value === "string") return { text: value };
  // No codegen context here, so a span referencing a selector/score/NBT throws by design.
  if (value instanceof TellrawPart) return tellrawJson(value);
  // An empty root, so no part's style carries on to the next.
  if (Array.isArray(value))
    return { text: "", extra: value.map((part) => tellrawJson(part)) };
  return value;
}

/** Text as a quoted JSON string, the NBT form before 1.21.5, e.g. `'{"text":"Excalibur"}'`. */
export function textSnbt(value: TextComponent): string {
  // Single quotes so the JSON's own quotes need no escaping; `\` and `'` still do.
  return `'${JSON.stringify(textObj(value)).replace(/[\\']/g, "\\$&")}'`;
}

/**
 * Text in a data component: an SNBT compound from 1.21.5, a quoted JSON string before.
 * Quoting it on 1.21.5+ shows the raw JSON in game and breaks `match_tool`.
 */
export function textCompound(
  value: TextComponent,
  version: VersionProfile,
): string {
  return atLeast(version, "1.21.5")
    ? JSON.stringify(textObj(value))
    : textSnbt(value);
}

/** JSON text component - the predicate form of the above. */
export function textJson(value: TextComponent): Record<string, unknown> {
  return textObj(value);
}

/** A book page as a text compound. Typed as a record so a JSON string page can't compile. */
export function pageJson(
  page: TellrawPart | string | TellrawPart[],
): Record<string, NbtInput> {
  if (Array.isArray(page)) {
    return { text: "", extra: page.map((part) => tellrawJson(part)) };
  }
  return typeof page === "string" ? { text: page } : tellrawJson(page);
}

/** A book page as NBT: a compound from 1.21.5, a JSON string before. */
export function pageNbt(
  page: TellrawPart | string | TellrawPart[],
  version: VersionProfile,
): NbtInput {
  const json = pageJson(page);
  return atLeast(version, "1.21.5") ? json : JSON.stringify(json);
}
