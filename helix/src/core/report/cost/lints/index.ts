// Lints from the Minecraft Wiki's "Optimizing a data pack", checked on rendered lines.
// Exact rules (exact.ts) run everywhere; the rest (tick.ts) only on tick-reachable code.
// Silence one with `dp.allow(rule, fn, why)`.
import type { Datapack } from "../../../ir/datapack";
import type { FunctionCost, Lint } from "../types";
import { linePeriod, type PackLines } from "../lines";
import { selectorsIn } from "../selectors";
import { allowLookup, packFacts } from "./context";
import {
  constantCondition,
  flushGroup,
  foldIntoSelector,
  groupExecute,
  macroScoreSet,
  missingType,
  redundantAs,
  vacuousExecute,
} from "./exact";
import { duplicateFunctions } from "./duplicate";
import { chainLimit } from "./chain";
import { plumbing } from "./plumbing";
import { handRolledLoop } from "./loop";
import { leakyItem } from "./leaky-item";
import { flushReads, repeatedNbtRead } from "./repeat-read";
import { collectScans, nbtWrite, pollTrigger, repeatedSelector } from "./tick";
import { fastPoll, slowPredicates } from "./fast-poll";
import type { AddLint, FnState, LineCheck } from "./types";

/** Runs every lint over the pack, splitting findings into open and `dp.allow`-ed. */
export function lint(
  dp: Datapack,
  pack: PackLines,
  roots: string[],
  period: Map<string, number>,
  guarded: Set<string>,
  costs: Map<string, FunctionCost>,
): { lints: Lint[]; allowedLints: Lint[] } {
  const allowedFor = allowLookup(dp, pack, roots);
  const facts = packFacts(pack, roots);
  const slow = slowPredicates(dp);

  const lints: Lint[] = [];
  const allowedLints: Lint[] = [];
  const leakyBases = new Set<string>();
  const addFor = (fn: string): AddLint => {
    const every = period.get(fn);
    return (rule, line, i, hint, at) => {
      const source = at ?? dp.sourceMap.get(fn)?.[i];
      const allowed = allowedFor(rule, fn);
      const entry: Lint = {
        rule,
        fn,
        line,
        hint,
        ...(every !== undefined && { period: linePeriod(line, every) }),
        ...(guarded.has(fn) && { guarded: true }),
        ...(allowed && { allowed }),
        ...(source && { source }),
      };
      (allowed ? allowedLints : lints).push(entry);
    };
  };
  for (const fn of [...pack.names()].sort((left, right) => left.localeCompare(right))) {
    const every = period.get(fn);
    const add = addFor(fn);
    const state: FnState = {
      known: new Map(),
      scans: new Map(),
      unbounded: new Set(costs.get(fn)?.unboundedScans ?? []),
      reads: new Map(),
    };

    // Rule order is the order findings are listed in.
    for (const [line, i] of pack.of(fn)) {
      const check: LineCheck = {
        fn,
        line,
        i,
        sels: line.includes("@") ? selectorsIn(line) : [],
        period: every,
        add,
      };
      constantCondition(check, state);
      groupExecute(check, state);
      vacuousExecute(check);
      foldIntoSelector(check);
      redundantAs(check);
      macroScoreSet(check);
      missingType(check, state);
      leakyItem(check, dp.version, leakyBases);
      if (every === undefined) continue;
      nbtWrite(check);
      repeatedNbtRead(check, state);
      collectScans(check, state);
      pollTrigger(check, facts);
      fastPoll(check, slow);
    }

    flushGroup(state, add);
    flushReads(state, add);
    repeatedSelector(state, add);
  }
  duplicateFunctions(dp, pack, addFor);
  chainLimit(dp, pack, addFor);
  plumbing(dp, addFor);
  handRolledLoop(dp, pack, addFor);
  return { lints: collapse(lints), allowedLints: collapse(allowedLints) };
}

/** One entry per rule + function + hint (the first line), counting the rest. */
function collapse(lints: Lint[]): Lint[] {
  const out = new Map<string, Lint>();
  for (const found of lints) {
    // Each plumbing call is its own author line to fix.
    const key = `${found.rule}|${found.fn}|${found.hint}|${found.rule === "plumbing" ? found.source : ""}`;
    const seen = out.get(key);
    if (seen) seen.count = (seen.count ?? 1) + 1;
    else out.set(key, { ...found });
  }
  return [...out.values()];
}
