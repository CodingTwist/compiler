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
  // Returning bodies first, so a one-line wrapper takes its callee's chain before the
  // one-command pass splices the wrapper away.
  inlineSingleCallFunctions(dp, json, { onlyReturning: true });
  inlineSingleCommandFunctions(dp, json);
  inlineSingleCallFunctions(dp, json);
}
