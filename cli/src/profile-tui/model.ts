// Turns a dump into the TUI's rows: the pack's functions, the hottest commands, or one
// function's lines with what each one calls folded in. Pure.
import type {
  ProfileDump,
  ProfileDumpSpan,
  ProfileReport,
  ProfileSpanReport,
} from "@helix-mc/helix";
import { describeChanges } from "../report/profile.js";

/** One row on screen. Times are per tick (or for the one worst tick). */
export interface Row {
  /** Matches the same row in another dump, for the delta  column. */
  key: string;
  /** Own time plus everything it calls. */
  ns: number;
  selfNs: number;
  calls?: number;
  /** The function this row is, or is a line of (as the report names it). */
  fn: string;
  text: string;
  line?: number;
  source?: string;
  /** The full function id that Enter goes into. */
  drill?: string;
  /** On the activity tab: the stretch Enter shows the functions of. */
  stretch?: number;
}

/** One screen of the navigation: a list or a function, and where its cursor is. */
export interface Screen {
  tab: "functions" | "commands" | "activity";
  /** Per tick over the capture, the worst tick, or one stretch of `report.activity` by index. */
  span: "average" | "worst" | number;
  /** Inside this function (full id). */
  fn?: string;
  sel: number;
  top: number;
}

export interface ViewState {
  /** Never empty; the last one is on screen and Esc pops it. */
  stack: Screen[];
  /** Rows by cost, or inside a function in file order. */
  order: "cost" | "line";
}

/** The root screen: every function, per tick. */
export const root = (): ViewState => ({
  stack: [{ tab: "functions", span: "average", sel: 0, top: 0 }],
  order: "cost",
});

/** A loaded dump and the report matched against the pack. */
export interface Data {
  dump: ProfileDump;
  report: ProfileReport;
  /** The pack's namespace, which the report leaves off its own function names. */
  ns: string;
}

export const here = (s: ViewState) => s.stack[s.stack.length - 1];

export function spanOf(
  d: Data,
  span: Screen["span"],
): { raw: ProfileDumpSpan; rep: ProfileSpanReport; per: number } {
  const stretch =
    typeof span === "number" ? d.report.activity[span] : undefined;
  if (stretch)
    return {
      raw: d.dump.segments![span as number],
      rep: stretch,
      per: stretch.to - stretch.from,
    };
  return span === "worst" && d.report.worstTick.index >= 0
    ? { raw: d.dump.worstTick, rep: d.report.worstTick, per: 1 }
    : { raw: d.dump, rep: d.report, per: Math.max(d.report.ticks, 1) };
}

/** The rows for where `state` is. */
export function rowsOf(d: Data, state: ViewState): Row[] {
  const screen = here(state);
  const { raw, rep, per } = spanOf(d, screen.span);
  const full = (fn: string) => (fn.includes(":") ? fn : `${d.ns}:${fn}`);
  if (screen.fn) return inside(d, raw, rep, screen.fn, per, state.order);
  if (screen.tab === "activity")
    return d.report.activity.map((a, i) => ({
      key: `stretch ${a.from}`,
      ns: a.avgNs,
      selfNs: a.peakNs,
      fn: `ticks ${a.from}–${a.to - 1}`,
      text: describeChanges(a) || "(start)",
      stretch: i,
    }));
  if (screen.tab === "functions")
    return rep.functions.map((f) => ({
      key: f.fn,
      ns: f.totalNs / per,
      selfNs: f.selfNs / per,
      calls: f.calls / per,
      fn: f.fn,
      text: f.fn,
      drill: full(f.fn),
    }));
  return rep.commands.map((c) => ({
    key: `${c.fn}\n${c.command}`,
    ns: c.selfNs / per,
    selfNs: c.selfNs / per,
    fn: c.fn,
    text: c.command || "(function entry)",
    line: c.line,
    source: c.source,
    drill: full(c.fn),
  }));
}

/** `id`'s own lines, each with the time of the function it calls added in. */
function inside(
  d: Data,
  raw: ProfileDumpSpan,
  rep: ProfileSpanReport,
  id: string,
  per: number,
  order: ViewState["order"],
): Row[] {
  const own = new Map<string, number>();
  const kids = new Map<string, number>();
  for (const f of raw.frames) {
    const i = f.stack.indexOf(id); // first, so recursion isn't counted twice
    if (i < 0) continue;
    const into = i === f.stack.length - 1 ? own : kids;
    const key = i === f.stack.length - 1 ? f.command : f.stack[i + 1];
    into.set(key, (into.get(key) ?? 0) + f.selfNs);
  }
  const fn = id.startsWith(`${d.ns}:`) ? id.slice(d.ns.length + 1) : id;
  const info = new Map(
    rep.commands.filter((c) => c.fn === fn).map((c) => [c.command, c]),
  );
  const used = new Set<string>();
  const rows: Row[] = [];
  for (const [cmd, self] of own) {
    // The dump keeps function stacks, not which line called; a line naming the callee did.
    const child = [...kids.keys()].find(
      (k) =>
        !used.has(k) &&
        new RegExp(`function ${escape(k)}(?![\\w/.:-])`).test(cmd),
    );
    if (child) used.add(child);
    const c = info.get(cmd);
    rows.push({
      key: cmd,
      ns: (self + (child ? kids.get(child)! : 0)) / per,
      selfNs: self / per,
      fn,
      text: cmd || "(function entry)",
      line: c?.line,
      source: c?.source,
      drill: child,
    });
  }
  // Called some other way (a tag, a macro line, a schedule).
  for (const [k, ns] of kids)
    if (!used.has(k))
      rows.push({
        key: `→${k}`,
        ns: ns / per,
        selfNs: 0,
        fn,
        text: `→ ${k}`,
        drill: k,
      });
  return order === "line"
    ? rows.sort((a, b) => (a.line ?? 1e9) - (b.line ?? 1e9))
    : rows.sort((a, b) => b.ns - a.ns);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
