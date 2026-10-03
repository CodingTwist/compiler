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

const operandJson = (x: number | ProviderBase, v: VersionProfile): unknown =>
  typeof x === "number" ? x : providerJson(x, v);

function fieldJson(f: ProviderField, v: VersionProfile): unknown {
  switch (f.kind) {
    case "json":
      return f.value;
    case "operand":
      return operandJson(f.value, v);
    case "operands":
      return f.value.map((x) => operandJson(x, v));
    case "holder":
      return scoreHolderJson(renderValue(f.score.target, v));
  }
}

/** The provider JSON for `p` on `v`. */
export function providerJson(p: ProviderBase, v: VersionProfile): unknown {
  const n = p.node;
  if (n.kind === "raw") return n.json;
  return Object.fromEntries(
    Object.entries(n.fields).map(([k, f]) => [k, fieldJson(f, v)]),
  );
}
