// The `chain-limit` rule: entry functions whose worst case runs more commands in one go than
// the game allows (`maxCommandChainLength`); past it the game stops silently.
import type { Datapack } from "../../../ir/datapack";
import { splitArgs } from "../../../sim/tokens";
import type { PackLines } from "../lines";
import type { AddLint } from "./types";

/** The game's default `maxCommandChainLength`. */
export const CHAIN_LIMIT = 65536;

const CLAUSES = new Set([
  "as",
  "at",
  "if",
  "unless",
  "store",
  "positioned",
  "rotated",
  "facing",
  "align",
  "anchored",
  "in",
  "on",
  "summon",
]);

/** One rendered line's own cost, the functions it runs, and whether it leaves the function. */
interface LineCost {
  cost: number;
  calls: string[];
  schedules: string[];
  exit: "none" | "guarded" | "always";
}

/**
 * `execute` clauses in `prefix`, by keyword.
 *
 * Approximate: an argument spelled like a keyword (an objective named `in`) counts too.
 */
function clauseCount(prefix: string): number {
  const words = splitArgs(prefix);
  let count = 0;
  for (let i = 1; i < words.length; i++) {
    if (!CLAUSES.has(words[i])) continue;
    if (words[i] === "as" && (words[i - 1] === "positioned" || words[i - 1] === "rotated"))
      continue;
    count++;
  }
  return count;
}

/** Shared costs for lines that only run commands, so a huge pack doesn't hold one object per line. */
const PLAIN: LineCost[] = [];
const plain = (cost: number): LineCost =>
  (PLAIN[cost] ??= { cost, calls: [], schedules: [], exit: "none" });

/** What one line costs, charged like the game: each clause, command and call is 1. */
function lineCost(line: string, fnRe: RegExp): LineCost {
  const costed = ownCost(line, fnRe);
  return costed.calls.length || costed.schedules.length || costed.exit !== "none"
    ? costed
    : plain(costed.cost);
}

function ownCost(line: string, fnRe: RegExp): LineCost {
  let rest = line.startsWith("$") ? line.slice(1) : line;
  let cost = 0;
  let guarded = false;
  let calls: string[] = [];
  if (rest.startsWith("execute ")) {
    const at = rest.indexOf(" run ");
    const prefix = at < 0 ? rest : rest.slice(0, at);
    const count = clauseCount(prefix);
    calls = [...prefix.matchAll(fnRe)].map((match) => match[1]); // `if function`
    if (at < 0)
      return { cost: Math.max(count, 1), calls, schedules: [], exit: "none" };
    cost += count;
    guarded = count > 0;
    rest = rest.slice(at + 5);
  }
  let exits = false;
  while (rest.startsWith("return run ")) {
    exits = true;
    rest = rest.slice("return run ".length);
  }
  if (/^return\b/.test(rest)) exits = true;
  const exit = exits ? (guarded ? "guarded" : "always") : "none";
  if (rest.startsWith("schedule ")) {
    const schedules = rest.startsWith("schedule function ")
      ? [...rest.matchAll(fnRe)].map((match) => match[1])
      : [];
    return { cost: cost + 1, calls, schedules, exit };
  }
  // A `function` command costs only the call it makes, which the callee's cost counts.
  const own = rest.startsWith("function ") ? 0 : 1;
  return {
    cost: cost + own,
    calls: [...calls, ...[...rest.matchAll(fnRe)].map((match) => match[1])],
    schedules: [],
    exit,
  };
}

/**
 * Flags each entry function (tag member, scheduled, public, or never called) whose worst case
 * passes {@link CHAIN_LIMIT}.
 *
 * A guarded `return run` is one branch, so a dispatch tree costs its heaviest path, not every
 * leaf. Recursion isn't counted. A function with a `chain-limit` allow counts as one call, so a
 * plugin can vouch for its own worst case without silencing the pack's entry function.
 */
export function chainLimit(
  dp: Datapack,
  pack: PackLines,
  addFor: (fn: string) => AddLint,
): void {
  const fnRe = new RegExp(`function ${dp.name}:([\\w/.\\-]+)`, "g");
  const lines = new Map<string, LineCost[]>();
  for (const fn of pack.names())
    lines.set(
      fn,
      pack.of(fn).map(([line]) => lineCost(line, fnRe)),
    );

  const allowed = dp.allowed.get("chain-limit");
  const memo = new Map<string, number>();
  const calleeCost = (fn: string): number =>
    allowed?.has(fn) ? 1 : cost(fn);
  const cost = (fn: string): number => {
    const known = memo.get(fn);
    if (known !== undefined) return Number.isNaN(known) ? 0 : known;
    memo.set(fn, NaN); // in progress: a recursive call adds nothing
    let acc = 1; // the call itself
    let best = 0;
    for (const costed of lines.get(fn) ?? []) {
      const lineSum = costed.cost + costed.calls.reduce((sum, callee) => sum + calleeCost(callee), 0);
      if (costed.exit === "always") {
        acc += lineSum;
        break;
      }
      if (costed.exit === "guarded") {
        best = Math.max(best, acc + lineSum);
        acc += costed.cost;
      } else acc += lineSum;
    }
    const total = Math.max(best, acc);
    memo.set(fn, total);
    return total;
  };

  const called = new Set<string>();
  const roots = new Set<string>([
    ...(dp.tags.get("load") ?? []),
    ...(dp.tags.get("tick") ?? []),
    ...dp.publicNames,
  ]);
  for (const ls of lines.values())
    for (const costed of ls) {
      costed.calls.forEach((callee) => called.add(callee));
      costed.schedules.forEach((scheduled) => roots.add(scheduled));
    }
  for (const fn of lines.keys()) if (!called.has(fn)) roots.add(fn);

  for (const root of [...roots].sort()) {
    if (!lines.has(root)) continue;
    const total = cost(root);
    if (total <= CHAIN_LIMIT) continue;
    const costs = lines.get(root)!;
    const at = costs.reduce(
      (best, next, k) => (lineTotal(next) > lineTotal(costs[best]) ? k : best),
      0,
    );
    const heaviest = costs[at];
    const [line, i] = pack.of(root)[at];
    const via = heaviest.calls.length
      ? `, most of it in ${dp.name}:${heaviest.calls[0]}`
      : "";
    addFor(root)(
      "chain-limit",
      line,
      i,
      `can run ${total} commands in one chain${via}; the game stops at ${CHAIN_LIMIT}. Split the work across ticks with schedule`,
    );
  }

  function lineTotal(costed: LineCost): number {
    return costed.cost + costed.calls.reduce((sum, callee) => sum + calleeCost(callee), 0);
  }
}
