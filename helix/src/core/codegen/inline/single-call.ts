// Inlines private functions called from exactly one plain `function` line into that caller.
import type { Datapack } from "../../ir/datapack";
import { dropFunction, keepsFile, referenceCounts } from "./rules";

/**
 * Splices each private function named only once, by a bare `function <id>` line, into the
 * function holding that line, and drops it.
 *
 * Skipped: macro bodies, `return` bodies unless the call is the caller's last line and nothing
 * reads the caller's result (a `return` would end the caller early or change its value),
 * functions that must keep their file, and calls from `load`/`tick` tag members, which stay a
 * short list of named calls.
 * `otherFiles` are the pack's JSON outputs, which may name functions too. `onlyReturning` splices
 * just the `return` bodies.
 */
export function inlineSingleCallFunctions(
  dp: Datapack,
  otherFiles: Iterable<string>,
  { onlyReturning = false } = {},
): void {
  const call = `function ${dp.name}:`;
  /** The function a bare call line names, or undefined for any other line. */
  const callee = (line: string) =>
    line.startsWith(call) && !line.includes(" ", call.length)
      ? line.slice(call.length)
      : undefined;

  const refs = referenceCounts(dp, otherFiles);
  const keeps = keepsFile(dp);
  const entries = new Set([...dp.tags.values()].flatMap((names) => [...names]));
  // Functions whose result something reads: a `return` spliced into them would change it.
  const resultRead = new Set<string>();
  const readRef = new RegExp(
    `(?:\\bstore\\b.*|return run function )${dp.name}:([\\w./-]+)`,
    "g",
  );
  for (const text of dp.files.values())
    for (const match of text.matchAll(readRef)) resultRead.add(match[1]);
  const callerOf = new Map<string, string>();
  for (const [name, text] of dp.files)
    for (const line of text.split("\n")) {
      const target = callee(line);
      if (target !== undefined) callerOf.set(target, name);
    }

  for (const name of [...callerOf.keys()]) {
    const caller = callerOf.get(name)!;
    const body = dp.files.get(name);
    if (
      body === undefined ||
      refs.get(name) !== 1 ||
      keeps(name) ||
      caller === name ||
      entries.has(caller)
    )
      continue;
    const lines = body ? body.split("\n") : [];
    if (lines.some((line) => line.startsWith("$"))) continue;
    if (lines.some((line) => /\breturn\b/.test(line))) {
      const callerLines = dp.files.get(caller)!.split("\n");
      const last = callerLines[callerLines.length - 1] === `${call}${name}`;
      if (!last || resultRead.has(caller)) continue;
    } else if (onlyReturning) continue;
    splice(dp, caller, name, `${call}${name}`, lines);
    // The bare calls that just moved now live in the caller.
    for (const line of lines) {
      const target = callee(line);
      if (target !== undefined) callerOf.set(target, caller);
    }
  }
}

/** Replaces the `call` line in `caller` with `lines`, `name`'s line info and sources, then drops `name`. */
function splice(
  dp: Datapack,
  caller: string,
  name: string,
  call: string,
  lines: string[],
): void {
  const text = dp.files.get(caller)!.split("\n");
  const at = text.indexOf(call);
  text.splice(at, 1, ...lines);
  dp.files.set(caller, text.join("\n"));
  dp.lineInfo.get(caller)?.splice(at, 1, ...(dp.lineInfo.get(name) ?? []));
  dp.sourceMap
    .get(caller)
    ?.splice(
      at,
      1,
      ...(dp.sourceMap.get(name) ?? Array(lines.length).fill(undefined)),
    );
  dropFunction(dp, name);
}
