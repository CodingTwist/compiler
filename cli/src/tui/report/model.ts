// Turns a cost report into the report view's rows: warnings by source, tick cost, allowed findings. Pure.
import type { CostReport } from "@helix-mc/helix";
import { NBT_READ_MIN_PERIOD } from "@helix-mc/helix/internal";
import type { Cursor } from "../keys.js";
import { findingsOf, groupFindings } from "./findings.js";

export type Tab = "warnings" | "cost" | "allowed";
export const TABS: Tab[] = ["warnings", "cost", "allowed"];

/** One screen: a tab's list, or one entry of it opened with Enter. */
export interface Screen extends Cursor {
  tab: Tab;
  /** The key of the row Enter went into. */
  open?: string;
}

export interface ReportState {
  /** Never empty; the last one is on screen and Esc pops it. */
  stack: Screen[];
}

/** The root screen: the warnings list. */
export const root = (): ReportState => ({
  stack: [{ tab: "warnings", sel: 0, top: 0 }],
});

export const here = (state: ReportState) => state.stack[state.stack.length - 1];

/** One row on screen. */
export interface Row {
  key: string;
  /** The left column: a hit count or a command total. */
  amount: string;
  label: string;
  /** Dim text after the label. */
  note: string;
  source?: string;
  /** Set when Enter opens a list behind this row. */
  drill?: string;
  /** From a library, so drawn dim. */
  library?: boolean;
  /** Three lines for the detail pane. */
  detail: [string, string, string];
}

/** The rows for where `state` is. */
export function rowsOf(report: CostReport, state: ReportState): Row[] {
  const screen = here(state);
  if (screen.tab === "warnings") return warningRows(report, screen.open);
  if (screen.tab === "cost") return costRows(report, screen.open);
  return allowedRows(report, screen.open);
}

function warningRows(report: CostReport, open?: string): Row[] {
  const groups = groupFindings(findingsOf(report));
  if (open) {
    const group = groups.find((candidate) => candidate.key === open);
    return (group?.findings ?? []).map((finding, i) => ({
      key: `${finding.fn} ${i}`,
      amount: finding.every,
      label: finding.fn,
      note: finding.line,
      source: finding.source,
      library: group!.library,
      detail: [finding.hint, finding.line, finding.allow ?? ""],
    }));
  }
  return groups.map((group) => {
    const first = group.findings[0];
    const count = group.findings.length;
    return {
      key: group.key,
      amount: `×${count}`,
      label: group.rule,
      note: group.where,
      source: group.source,
      drill: count > 1 ? group.key : undefined,
      library: group.library,
      detail: [
        first.hint,
        `${first.fn}: ${first.line}`,
        count > 1
          ? `${count} functions - enter lists them`
          : (first.allow ?? ""),
      ],
    };
  });
}

function costRows(report: CostReport, open?: string): Row[] {
  if (open) {
    const tickRoot = report.tickRoots.find(
      (candidate) => candidate.root === open,
    );
    if (!tickRoot) return [];
    const self: Row = {
      key: "self",
      amount: String(tickRoot.selfCommands),
      label: "self",
      note: "",
      detail: [`${tickRoot.root}'s own lines`, "", ""],
    };
    return [
      self,
      ...tickRoot.breakdown.map((call) => ({
        key: call.callee,
        amount: String(call.commands),
        label: call.callee,
        note: call.guard,
        detail: [
          `${call.callee}: ${call.commands} cmds, ${call.functions} fn(s)`,
          call.guard ? `⟵ ${call.guard}` : "unconditional",
          "",
        ] as Row["detail"],
      })),
    ];
  }
  return report.tickRoots.map((tickRoot) => ({
    key: tickRoot.root,
    amount: String(tickRoot.worstCaseCommands),
    label: tickRoot.root,
    note: `${tickRoot.reachableFunctions} fn(s)${tickRoot.recursive ? ", recursive - lower bound" : ""}`,
    drill: tickRoot.breakdown.length ? tickRoot.root : undefined,
    detail: [
      `${tickRoot.root}: worst case ${tickRoot.worstCaseCommands} cmds/tick`,
      `${tickRoot.reachableFunctions} function(s) reachable`,
      tickRoot.recursive ? "recursive, so this is a lower bound" : "",
    ],
  }));
}

function allowedRows(report: CostReport, open?: string): Row[] {
  // Keyed by function and reason, so a function allowed twice for one reason shows once.
  const byRule = new Map<string, Map<string, { fn: string; why: string }>>();
  const add = (rule: string, fn: string, why: string) => {
    const reasons = byRule.get(rule) ?? new Map();
    reasons.set(`${fn} ${why}`, { fn, why });
    byRule.set(rule, reasons);
  };
  for (const read of report.nbtReads)
    if (read.allowed && read.period < NBT_READ_MIN_PERIOD)
      add("nbt-read", read.fn, read.allowed);
  for (const lint of report.allowedLints)
    add(lint.rule, lint.fn, lint.allowed ?? "");
  if (open)
    return [...(byRule.get(open) ?? [])].map(([key, { fn, why }]) => ({
      key,
      amount: "",
      label: fn,
      note: why,
      detail: [fn, why, ""],
    }));
  return [...byRule].map(([rule, reasons]) => ({
    key: rule,
    amount: `×${reasons.size}`,
    label: rule,
    note: "",
    drill: rule,
    detail: [`${reasons.size} allowed ${rule}`, "enter lists them with why", ""],
  }));
}
