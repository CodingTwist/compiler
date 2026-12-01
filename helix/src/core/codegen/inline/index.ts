// Inlines private helper functions into their callers: one-command ones at every call site,
// longer ones when a single plain `function` line is their only caller.
import type { Datapack } from "../../ir/datapack";
import { inlineSingleCommandFunctions } from "./single-command";
import { inlineSingleCallFunctions } from "./single-call";

export { inlineSingleCommandFunctions, inlineSingleCallFunctions };

/** Runs both inlining passes; `otherFiles` are the pack's JSON outputs, which may name functions. */
export function inlineFunctions(
  dp: Datapack,
  otherFiles: Iterable<string>,
): void {
  const json = [...otherFiles];
  inlineSingleCommandFunctions(dp, json);
  inlineSingleCallFunctions(dp, json);
}
