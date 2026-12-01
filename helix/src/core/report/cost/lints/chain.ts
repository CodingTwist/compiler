// The `chain-limit` rule: entry functions whose worst case runs more commands in one go than
// the game allows (`maxCommandChainLength`); past it the game stops silently.
import type { Datapack } from "../../../ir/datapack";
import { splitArgs } from "../../../sim/tokens";
import { indexedCommandLines } from "../lines";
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
  const t = splitArgs(prefix);
  let n = 0;
  for (let i = 1; i < t.length; i++) {
    if (!CLAUSES.has(t[i])) continue;
    if (t[i] === "as" && (t[i - 1] === "positioned" || t[i - 1] === "rotated"))
      continue;
    n++;
  }
  return n;
}

/** What one line costs, charged like the game: each clause, command and call is 1. */
function lineCost(line: string, ns: string): LineCost {
  const fnRe = new RegExp(`function ${ns}:([\\w/.\\-]+)`, "g");
  let s = line.startsWith("$") ? line.slice(1) : line;
  let cost = 0;
  let guarded = false;
  let calls: string[] = [];
  if (s.startsWith("execute ")) {
    const at = s.indexOf(" run ");
    const prefix = at < 0 ? s : s.slice(0, at);
    const n = clauseCount(prefix);
    calls = [...prefix.matchAll(fnRe)].map((m) => m[1]); // `if function`
    if (at < 0)
      return { cost: Math.max(n, 1), calls, schedules: [], exit: "none" };
    cost += n;
    guarded = n > 0;
    s = s.slice(at + 5);
  }
  let exits = false;
  while (s.startsWith("return run ")) {
    exits = true;
    s = s.slice("return run ".length);
  }
  if (/^return\b/.test(s)) exits = true;
  const exit = exits ? (guarded ? "guarded" : "always") : "none";
  if (s.startsWith("schedule ")) {
    const schedules = s.startsWith("schedule function ")
      ? [...s.matchAll(fnRe)].map((m) => m[1])
      : [];
    return { cost: cost + 1, calls, schedules, exit };
  }
  // A `function` command costs only the call it makes, which the callee's cost counts.
  const own = s.startsWith("function ") ? 0 : 1;
  return {
    cost: cost + own,
    calls: [...calls, ...[...s.matchAll(fnRe)].map((m) => m[1])],
    schedules: [],
    exit,
  };
}

/**
 * Flags each entry function (tag member, scheduled, public, or never called) whose worst case
 * passes {@link CHAIN_LIMIT}.
 *
 * A guarded `return run` is one branch, so a dispatch tree costs its heaviest path, not every
 * leaf. Recursion isn't counted.
 */
export function chainLimit(
  dp: Datapack,
  addFor: (fn: string) => AddLint,
): void {
  const lines = new Map<string, [string, number, LineCost][]>();
  for (const [fn, text] of dp.files)
    lines.set(
      fn,
      indexedCommandLines(text).map(([l, i]) => [l, i, lineCost(l, dp.name)]),
    );

  const memo = new Map<string, number>();
  const cost = (fn: string): number => {
    const known = memo.get(fn);
    if (known !== undefined) return Number.isNaN(known) ? 0 : known;
    memo.set(fn, NaN); // in progress: a recursive call adds nothing
    let acc = 1; // the call itself
    let best = 0;
    for (const [, , l] of lines.get(fn) ?? []) {
      const c = l.cost + l.calls.reduce((a, callee) => a + cost(callee), 0);
      if (l.exit === "always") {
        acc += c;
        break;
      }
      if (l.exit === "guarded") {
        best = Math.max(best, acc + c);
        acc += l.cost;
      } else acc += c;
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
    for (const [, , l] of ls) {
      l.calls.forEach((c) => called.add(c));
      l.schedules.forEach((c) => roots.add(c));
    }
  for (const fn of lines.keys()) if (!called.has(fn)) roots.add(fn);

  for (const root of [...roots].sort()) {
    if (!lines.has(root)) continue;
    const total = cost(root);
    if (total <= CHAIN_LIMIT) continue;
    const [line, i, heaviest] = lines
      .get(root)!
      .reduce((a, b) => (lineTotal(b) > lineTotal(a) ? b : a));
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

  function lineTotal([, , l]: [string, number, LineCost]): number {
    return l.cost + l.calls.reduce((a, c) => a + cost(c), 0);
  }
}
