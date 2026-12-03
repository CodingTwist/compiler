// Finds runs of lines sharing `execute` clauses, and where they must split.
import { Effect, staysPut, type SharedClause } from "../../ir/line-info";
import { renderSel, selectorsIn } from "../../report/cost/selectors";
import type { Line, Run } from "./types";
import type { ReachOf } from "./reach";
import { clauseDeps, conflicts, type TouchOf } from "./touch";

/**
 * Clauses `line` may share: none once it holds a `return`, which would exit the group
 * instead, and none from a forking clause on unless the line stays on `@s` (or on its
 * position, for a fork that moves), or `reorder` says entities don't depend on each
 * other's order.
 */
function shareable(
  line: Line,
  reachOf: ReachOf,
  reorder: boolean,
): SharedClause[] {
  if (line.info.exits) return [];
  const clauses = line.info.clauses;
  const fork = clauses.findIndex((clause) => clause.forks);
  if (fork < 0 || reorder) return clauses;
  const reach = reachOf(line.info);
  const stays = clauses[fork].perPosition
    ? reach.placed && staysPut(clauses.slice(fork + 1))
    : reach.local;
  return stays ? clauses : clauses.slice(0, fork);
}

/** Selector arguments an `if entity @s[...]` can test in place of the `as` that had them. */
const INTRINSIC = new Set([
  "tag",
  "type",
  "team",
  "name",
  "gamemode",
  "level",
  "advancements",
  "x_rotation",
  "y_rotation",
]);

/**
 * `line` with its `as @e[A,B]` turned into the run's `as @e[A]` and an `if entity @s[B]`
 * after the clauses it shares, or `line` itself when that isn't the same. On `@s`, `as` and
 * `if entity` mix.
 */
export function narrow(line: Line, shared: SharedClause[]): Line {
  const own = line.info.clauses;
  let i = 0;
  while (i < own.length && i < shared.length && own[i].text === shared[i].text)
    i++;
  if (i >= own.length || i >= shared.length) return line;
  const form = (text: string) =>
    text.startsWith("as ") ? "as" : text.startsWith("if entity @s") ? "if" : "";
  const forms = [form(own[i].text), form(shared[i].text)];
  if (!forms[0] || !forms[1]) return line;
  const [wide] = selectorsIn(shared[i].text);
  const [mine] = selectorsIn(own[i].text);
  if (mine.kind !== wide.kind) return line;
  // On `@s`, `as` and `if entity` test the same one entity, so either stands in for the other.
  if (wide.kind !== "@s" && forms.includes("if")) return line;
  // `limit`/`sort` (and `@n`'s own) pick from the whole set, so a filter after them differs.
  if (!/@[eas]/.test(wide.kind)) return line;
  if (wide.args.some(([key]) => key === "limit" || key === "sort")) return line;
  const extra = mine.args.map(([key, value]) => `${key}=${value}`);
  for (const [key, value] of wide.args) {
    const at = extra.indexOf(`${key}=${value}`);
    if (at < 0) return line;
    extra.splice(at, 1);
  }
  const args = extra.map((arg): [string, string] => {
    const eq = arg.indexOf("=");
    return [arg.slice(0, eq), arg.slice(eq + 1)];
  });
  if (!args.every(([key]) => INTRINSIC.has(key))) return line;

  // The filter goes after the shared clauses that keep `@s`, so they still match.
  let next = i + 1;
  while (
    next < own.length &&
    next < shared.length &&
    own[next].text === shared[next].text &&
    !/^(as|on|summon) /.test(own[next].text)
  )
    next++;
  const head = `execute ${own
    .slice(0, next)
    .map((clause) => clause.text)
    .join(" ")} `;
  if (!line.text.startsWith(head)) return line;
  const clauses = [...shared.slice(0, i + 1), ...own.slice(i + 1, next)];
  const filter = args.length ? [`if entity ${renderSel("@s", args)}`] : [];
  return {
    ...line,
    text: `execute ${[...clauses.map((clause) => clause.text), ...filter].join(" ")} ${line.text.slice(head.length)}`,
    info: { ...line.info, clauses, open: false },
    original: line,
  };
}

/** Splits `lines` into runs; a line that shares nothing is a run of its own. */
export function findRuns(
  lines: Line[],
  reachOf: ReachOf,
  reorder: boolean,
): Run[] {
  const runs: Run[] = [];
  let run: Run = { lines: [], shared: [] };
  // Comments after the run's last command, which only join if another command does.
  let pending: Line[] = [];

  const close = () => {
    if (run.lines.length) runs.push(run);
    for (const line of pending) runs.push({ lines: [line], shared: [] });
    run = { lines: [], shared: [] };
    pending = [];
  };

  for (const plain of lines) {
    if (plain.info.comment) {
      pending.push(plain);
      continue;
    }
    const line = run.lines.length ? narrow(plain, run.shared) : plain;
    const shared = commonPrefix(run.shared, shareable(line, reachOf, reorder));
    if (run.lines.length && shared.length) {
      run.lines.push(...pending, line);
      run.shared = shared;
      pending = [];
    } else {
      close();
      run = { lines: [plain], shared: shareable(plain, reachOf, reorder) };
    }
  }
  close();
  return runs;
}

/** Splits `run` after each line that could change what its shared clauses pick. */
export function splitAtBlockers(
  run: Run,
  reachOf: ReachOf,
  touchOf: TouchOf,
  deps: ReturnType<typeof clauseDeps>,
): Run[] {
  const lastCommand = run.lines.filter((line) => !line.info.comment).at(-1);

  const parts: Run[] = [];
  let part: Line[] = [];
  for (const line of run.lines) {
    part.push(line);
    // Nothing re-reads the prefix after the last line, so it may do anything.
    if (line.info.comment || line === lastCommand) continue;
    const reach = reachOf(line.info);
    // A placed line changes only blocks, which no shareable selector reads.
    if (reach.placed || reach.effect === Effect.NONE) continue;
    const changes = touchOf(line.text, line.info);
    if (changes.some((change) => deps.some((dep) => conflicts(change, dep)))) {
      parts.push({ lines: part, shared: run.shared });
      part = [];
    }
  }
  if (part.length) parts.push({ lines: part, shared: run.shared });
  return parts;
}

/**
 * Whether a call saves work: it costs one command, and a scan, fork or filter costs more.
 * A filter (`if entity @s[tag=x]`) usually fails, and then one check stands in for each line's.
 */
export function worthGrouping(part: Run): boolean {
  if (!part.shared.length) return false;
  const commands = part.lines.filter((line) => !line.info.comment).length;
  const costly = part.shared.some(
    (clause) => clause.scans || clause.forks || clause.kind === "other",
  );
  return commands >= (costly ? 2 : 3);
}

/** The longest run of clauses `a` and `b` both start with. */
function commonPrefix(clauses: SharedClause[], other: SharedClause[]): SharedClause[] {
  let i = 0;
  while (i < clauses.length && i < other.length && clauses[i].text === other[i].text) i++;
  return clauses.slice(0, i);
}
