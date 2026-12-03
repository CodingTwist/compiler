// Serializes JS values to SNBT for a version, rendering any embedded value.
import type { VersionProfile } from "../../../../versions/profile";
import { isCommandValue, LoweredValue } from "../../../values/value";
import { NbtArray, NbtNum, NbtValue, type NbtInput } from "../../../values/nbt";
import { renderValue } from "../render";
import { lowerNbt } from "./values";

const BARE_KEY = /^[A-Za-z0-9_.+-]+$/;

/** Control characters with short SNBT escapes, matching vanilla; others use `\xHH`. */
const CONTROL_ESCAPE: Readonly<Record<number, string>> = {
  8: "b",
  9: "t",
  10: "n",
  12: "f",
  13: "r",
};

/**
 * Quotes a string, escaping control characters like vanilla does.
 * An unescaped newline would split the command across lines and fail to parse.
 */
function quote(text: string): string {
  // eslint-disable-next-line no-control-regex -- matching control characters is the point
  return `"${text.replace(/[\\"\x00-\x1f]/g, (ch) => {
    if (ch === "\\" || ch === '"') return "\\" + ch;
    const code = ch.charCodeAt(0);
    const named = CONTROL_ESCAPE[code];
    return named !== undefined
      ? `\\${named}`
      : `\\x${code.toString(16).padStart(2, "0")}`;
  })}"`;
}

/**
 * Quotes an embedded value if SNBT won't accept it bare, e.g. an id with a colon.
 * Compounds and lists are left as rendered.
 */
function embed(rendered: string): string {
  if (rendered.startsWith("{") || rendered.startsWith("[")) return rendered;
  return BARE_KEY.test(rendered) ? rendered : quote(rendered);
}

/** Serialize a JS value to SNBT, rendering any embedded value. */
export function toSnbt(value: NbtInput, version: VersionProfile): string {
  if (value instanceof NbtNum) return value.render();
  const nbt = lowerNbt(value, version);
  if (nbt !== undefined) {
    // An `Nbt` value embeds as rendered, like any other value.
    const out = toSnbt(nbt, version);
    return value instanceof NbtValue ? embed(out) : out;
  }
  if (value instanceof NbtArray) return value.render();
  if (value instanceof LoweredValue || isCommandValue(value))
    return embed(renderValue(value, version));
  if (typeof value === "string") return quote(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    return `[${value.map((element) => toSnbt(element, version)).join(",")}]`;
  }
  const entries = Object.entries(value).filter(([, field]) => field !== undefined);
  return `{${entries
    .map(([key, field]) => `${BARE_KEY.test(key) ? key : quote(key)}:${toSnbt(field, version)}`)
    .join(",")}}`;
}
