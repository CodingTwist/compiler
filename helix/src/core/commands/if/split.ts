// Turns a long if/elif chain on one score into a binary search over its ranges.
import { FunctionNode, Range } from "../../ir/node";
import { CodegenContext } from "../../ir/commandhandler";
import { commitLines } from "../../ir/generate";
import type { VersionProfile } from "../../../versions/profile";
import { renderArg } from "../../ir/command-builder";
import type { Clause } from "../execute/types";
import type { ChainLink } from "./links";
import type { IfElseNode } from "./nodes";
import { toChains } from "./normalize";
import { emitUnder, returnRun, type Line } from "./render";

/** Fewest branches worth splitting; below this a flat chain is as fast (measured on 26.3). */
export const SPLIT_MIN = 16;
/** Most branches in one function of the search. */
const LEAF = 8;

type ScoreTest = Extract<Clause, { kind: "scoreMatches" }>;

/**
 * The chain's branches sorted by range, when there are at least {@link SPLIT_MIN}, each is one
 * `if score ... matches` on the same score, and no two ranges overlap; otherwise undefined.
 *
 * Disjoint ranges can't depend on first-match order, so they can be searched in any order.
 */
export function splitBranches(
  node: IfElseNode,
  version: VersionProfile,
): { test: ScoreTest; body: FunctionNode }[] | undefined {
  const all = [
    { condition: node.condition, body: node.thenBody },
    ...node.elifs,
  ];
  if (all.length < SPLIT_MIN) return undefined;
  const branches: { test: ScoreTest; body: FunctionNode }[] = [];
  for (const { condition, body } of all) {
    const test = scoreTest(condition);
    if (!test) return undefined;
    branches.push({ test, body });
  }
  branches.sort((left, right) => lowest(left.test) - lowest(right.test));
  const tests = branches.map((branch) => branch.test);
  return sameScore(tests, version) && disjoint(tests) ? branches : undefined;
}

/**
 * Emits a search over `branches` (sorted, each line a `return run`) into `out`. Up to
 * {@link LEAF} branches are tested directly; more are halved, each half searched in its own
 * `<name>_<n>` function behind a test of its whole span.
 *
 * Every function ends with `orElse`, so a value between ranges still reaches it once.
 */
export function emitSearch(
  out: CodegenContext,
  branches: { test: ScoreTest; line: Line }[],
  orElse: Line | undefined,
  name: string,
): void {
  let count = 0;
  const search = (into: CodegenContext, part: typeof branches) => {
    if (part.length <= LEAF) {
      for (const { test, line } of part) emitUnder(into, link(test), line);
    } else {
      for (const half of halves(part)) {
        const sub = new CodegenContext(out.datapack, out.dispatcher);
        search(sub, half);
        const call = commitLines(`${name}_${count++}`, out.datapack, sub);
        emitUnder(into, link(span(half.map((branch) => branch.test))), returnRun(call));
      }
    }
    if (orElse) into.emit(orElse.cmd, orElse.info);
  };
  search(out, branches);
}

/** The condition's score test, when it is exactly one `if score ... matches`. */
function scoreTest(
  condition: Parameters<typeof toChains>[0],
): ScoreTest | undefined {
  const chains = toChains(condition);
  const only =
    chains.length === 1 && chains[0].length === 1 ? chains[0][0] : undefined;
  return only?.kind === "scoreMatches" && only.mode === "if" ? only : undefined;
}

/** Whether every test reads the same score. */
function sameScore(tests: ScoreTest[], version: VersionProfile): boolean {
  const key = (test: ScoreTest) =>
    `${test.score.objective.objective} ${renderArg(test.score.target, version)}`;
  return tests.every((test) => key(test) === key(tests[0]));
}

/** Whether each sorted range ends below where the next starts. */
function disjoint(sorted: ScoreTest[]): boolean {
  return sorted.every(({ range }, i) => {
    const next = sorted[i + 1]?.range;
    return (
      !next ||
      (range.max !== undefined &&
        next.min !== undefined &&
        range.max < next.min)
    );
  });
}

/** One test covering the first to the last of `sorted`. */
const span = (sorted: ScoreTest[]): ScoreTest => ({
  ...sorted[0],
  range: new Range(sorted[0].range.min, sorted[sorted.length - 1].range.max),
});

const lowest = (test: ScoreTest) => test.range.min ?? -Infinity;
const link = (test: ScoreTest): ChainLink[] => [
  { kind: "clauses", clauses: [test] },
];

function halves<T>(items: T[]): T[][] {
  const mid = items.length >> 1;
  return [items.slice(0, mid), items.slice(mid)];
}
