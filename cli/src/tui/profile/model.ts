// Turns a dump into the TUI's rows: the pack's functions, the hottest commands, or one
// function's lines with what each one calls folded in. Pure.
import type {
  ProfileDump,
  ProfileDumpSpan,
  ProfileReport,
  ProfileSpanReport,
} from "@helix-mc/helix";
import { describeChanges } from "../../report/profile.js";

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

export const here = (state: ViewState) => state.stack[state.stack.length - 1];

export function spanOf(
  data: Data,
  span: Screen["span"],
): { raw: ProfileDumpSpan; rep: ProfileSpanReport; per: number } {
  const stretch =
    typeof span === "number" ? data.report.activity[span] : undefined;
  if (stretch)
    return {
      raw: data.dump.segments![span as number],
      rep: stretch,
      per: stretch.to - stretch.from,
    };
  return span === "worst" && data.report.worstTick.index >= 0
    ? { raw: data.dump.worstTick, rep: data.report.worstTick, per: 1 }
    : { raw: data.dump, rep: data.report, per: Math.max(data.report.ticks, 1) };
}

/** The rows for where `state` is. */
export function rowsOf(data: Data, state: ViewState): Row[] {
  const screen = here(state);
  const { raw, rep, per } = spanOf(data, screen.span);
  const full = (fn: string) => (fn.includes(":") ? fn : `${data.ns}:${fn}`);
  if (screen.fn) return inside(data, raw, rep, screen.fn, per, state.order);
  if (screen.tab === "activity")
    return data.report.activity.map((stretch, i) => ({
      key: `stretch ${stretch.from}`,
      ns: stretch.avgNs,
      selfNs: stretch.peakNs,
      fn: `ticks ${stretch.from}–${stretch.to - 1}`,
      text: describeChanges(stretch) || "(start)",
      stretch: i,
    }));
  if (screen.tab === "functions")
    return rep.functions.map((profiled) => ({
      key: profiled.fn,
      ns: profiled.totalNs / per,
      selfNs: profiled.selfNs / per,
      calls: profiled.calls / per,
      fn: profiled.fn,
      text: profiled.fn,
      drill: full(profiled.fn),
    }));
  return rep.commands.map((command) => ({
    key: `${command.fn}\n${command.command}`,
    ns: command.selfNs / per,
    selfNs: command.selfNs / per,
    fn: command.fn,
    text: command.command || "(function entry)",
    line: command.line,
    source: command.source,
    drill: full(command.fn),
  }));
}

/** `id`'s own lines, each with the time of the function it calls added in. */
function inside(
  data: Data,
  raw: ProfileDumpSpan,
  rep: ProfileSpanReport,
  id: string,
  per: number,
  order: ViewState["order"],
): Row[] {
  const own = new Map<string, number>();
  const kids = new Map<string, number>();
  for (const frame of raw.frames) {
    const i = frame.stack.indexOf(id); // first, so recursion isn't counted twice
    if (i < 0) continue;
    const into = i === frame.stack.length - 1 ? own : kids;
    const key = i === frame.stack.length - 1 ? frame.command : frame.stack[i + 1];
    into.set(key, (into.get(key) ?? 0) + frame.selfNs);
  }
  const fn = id.startsWith(`${data.ns}:`) ? id.slice(data.ns.length + 1) : id;
  const info = new Map(
    rep.commands.filter((command) => command.fn === fn).map((entry) => [entry.command, entry]),
  );
  const used = new Set<string>();
  const rows: Row[] = [];
  for (const [cmd, self] of own) {
    // The dump keeps function stacks, not which line called; a line naming the callee did.
    const child = [...kids.keys()].find(
      (kid) =>
        !used.has(kid) &&
        new RegExp(`function ${escape(kid)}(?![\\w/.:-])`).test(cmd),
    );
    if (child) used.add(child);
    const command = info.get(cmd);
    rows.push({
      key: cmd,
      ns: (self + (child ? kids.get(child)! : 0)) / per,
      selfNs: self / per,
      fn,
      text: cmd || "(function entry)",
      line: command?.line,
      source: command?.source,
      drill: child,
    });
  }
  // Called some other way (a tag, a macro line, a schedule).
  for (const [kid, ns] of kids)
    if (!used.has(kid))
      rows.push({
        key: `→${kid}`,
        ns: ns / per,
        selfNs: 0,
        fn,
        text: `→ ${kid}`,
        drill: kid,
      });
  return order === "line"
    ? rows.sort((left, right) => (left.line ?? 1e9) - (right.line ?? 1e9))
    : rows.sort((left, right) => right.ns - left.ns);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
