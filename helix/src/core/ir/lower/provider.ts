// Lowers `/compute` context providers to their JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import type {
  ProviderBase,
  ProviderField,
} from "../../values/context-provider/types";
import { renderValue } from "./render";

/** Whether a rendered score holder is a selector `/compute` can't read (anything but `@s`). */
export const unreadableHolder = (holder: string): boolean =>
  holder.startsWith("@") && holder !== "@s";

/** The `score` provider's `target` for a rendered holder. */
function scoreHolderJson(holder: string): unknown {
  if (holder === "@s") return { type: "context", target: "this" };
  if (unreadableHolder(holder))
    throw new Error(
      `/compute can't read the score of \`${holder}\`: it only reads fake players and @s. ` +
        `Run it under \`execute as ${holder}\` and read @s, or copy the score to a fake player first.`,
    );
  return { type: "fixed", name: holder };
}

const operandJson = (
  x: number | ProviderBase,
  version: VersionProfile,
): unknown => (typeof x === "number" ? x : providerJson(x, version));

function fieldJson(field: ProviderField, version: VersionProfile): unknown {
  switch (field.kind) {
    case "json":
      return field.value;
    case "operand":
      return operandJson(field.value, version);
    case "operands":
      return field.value.map((x) => operandJson(x, version));
    case "holder":
      return scoreHolderJson(renderValue(field.score.target, version));
  }
}

/**
 * The provider for `provider` on `version` as command text.
 *
 * A whole number outside int range is written with `.0`: the game reads a bare one as an int
 * and rejects the command ("Expected literal ."). A fraction is written as the shortest
 * decimal with the same 32-bit float, since that's all `/compute` keeps.
 */
export function providerText(
  provider: ProviderBase,
  version: VersionProfile,
): string {
  // Written directly rather than through providerJson: big packs render millions of these.
  const providerNode = provider.node;
  if (providerNode.kind === "raw") return toText(providerNode.json);
  let text = "{";
  for (const key in providerNode.fields) {
    const field = fieldText(providerNode.fields[key], version);
    if (field === undefined) continue;
    text += `${text.length > 1 ? "," : ""}${JSON.stringify(key)}:${field}`;
  }
  return `${text}}`;
}

function fieldText(
  field: ProviderField,
  version: VersionProfile,
): string | undefined {
  switch (field.kind) {
    case "json":
      return field.value === undefined ? undefined : toText(field.value);
    case "operand":
      return operandText(field.value, version);
    case "operands":
      return `[${field.value.map((x) => operandText(x, version)).join(",")}]`;
    case "holder":
      return toText(scoreHolderJson(renderValue(field.score.target, version)));
  }
}

const operandText = (
  x: number | ProviderBase,
  version: VersionProfile,
): string => (typeof x === "number" ? toText(x) : providerText(x, version));

function toText(x: unknown): string {
  if (typeof x === "number") {
    if (Number.isInteger(x))
      return (x | 0) !== x && Math.abs(x) < 1e21 ? `${x}.0` : `${x}`;
    return Number.isFinite(x) ? float32Text(x) : "null";
  }
  if (Array.isArray(x)) return `[${x.map(toText).join(",")}]`;
  if (x !== null && typeof x === "object") {
    const fields = Object.entries(x).filter(([, field]) => field !== undefined);
    return `{${fields.map(([key, field]) => `${JSON.stringify(key)}:${toText(field)}`).join(",")}}`;
  }
  return JSON.stringify(x);
}

/** The shortest decimal that reads back as the same 32-bit float as `x`. */
export function float32Text(x: number): string {
  // Search from the float itself: 9 digits of it always read back, so the loop always returns.
  const float = Math.fround(x);
  for (let digits = 1; ; digits++) {
    const short = +float.toPrecision(digits);
    if (Math.fround(short) === float)
      return Number.isInteger(short) && Math.abs(short) < 1e21
        ? `${short}.0`
        : `${short}`;
  }
}

/** The provider JSON for `p` on `v`. */
export function providerJson(
  provider: ProviderBase,
  version: VersionProfile,
): unknown {
  const providerNode = provider.node;
  if (providerNode.kind === "raw") return providerNode.json;
  return Object.fromEntries(
    Object.entries(providerNode.fields).map(([key, field]) => [
      key,
      fieldJson(field, version),
    ]),
  );
}
