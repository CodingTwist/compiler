// `repeated-nbt-read`: one function reading the same entity's NBT more than once.
import type { AddLint, FnState, LineCheck, ReadRun } from "./types";

/** Every read of an entity saves all of its NBT, so two reads of one entity cost two saves. */
const READ = /\bdata get entity (\S+)/;
/** Clauses that change who `@s` is. */
const RETARGET = /\b(?:as|on) \S+/g;

/** Counts reads per entity, reporting a run of 2+ once something could change the entity. */
export function repeatedNbtRead({ line, i, add }: LineCheck, state: FnState): void {
  const target = READ.exec(line)?.[1];
  if (target) {
    // `@s` names a different entity under each `as`/`on`.
    const key = `${(line.match(RETARGET) ?? []).join(" ")}|${target}`;
    const run = state.reads.get(key);
    if (run) run.count++;
    else state.reads.set(key, { target, line, i, count: 1 });
    return;
  }
  if (state.reads.size === 0) return;
  // A call may change any entity; another mention (a teleport, a data modify) may change this one.
  for (const [key, run] of state.reads)
    if (/\bfunction /.test(line) || line.includes(run.target)) {
      reportRead(run, add);
      state.reads.delete(key);
    }
}

/** Reports every open run of reads, at the end of the function. */
export function flushReads(state: FnState, add: AddLint): void {
  for (const run of state.reads.values()) reportRead(run, add);
  state.reads.clear();
}

function reportRead(run: ReadRun, add: AddLint): void {
  if (run.count < 2) return;
  add(
    "repeated-nbt-read",
    run.line,
    run.i,
    `${run.count} reads of ${run.target}'s NBT in a row, each saving all of it - read it once with \`sel.snapshot(storage)\` and take the values from the copy`,
  );
}
