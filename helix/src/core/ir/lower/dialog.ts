// Lowers a `DialogDef` to dialog JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import type { DialogDef } from "../../values/dialog";
import { DIALOGS } from "../../values/schema/vanilla.generated";
import { checkGate } from "./data-json";
import { schemaJson } from "./schema";

/** The dialog file for `def` on `v`. */
export function dialogJson(def: DialogDef, version: VersionProfile): unknown {
  checkGate({ since: "1.21.6" }, "a dialog", version);
  const what = `dialog minecraft:${def.type}`;
  return {
    type: `minecraft:${def.type}`,
    ...schemaJson(DIALOGS[def.type], def.args, version, what),
  };
}
