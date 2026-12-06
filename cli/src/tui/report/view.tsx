// The report view: totals, tabs, the list, and a detail pane for the selected row.
import { Box, Text, useApp, useInput } from "ink";
import { useEffect, useState } from "react";
import type { CostReport } from "@helix-mc/helix";
import { keyName } from "../keys.js";
import { fit, useSize } from "../layout.js";
import { findingsOf } from "./findings.js";
import { here, rowsOf, TABS, type ReportState, type Row } from "./model.js";
import { press, type Effect } from "./nav.js";

// Header (2), tabs (1) and the detail pane (5).
const CHROME = 2 + 1 + 5;

/** Rows that fit between the tabs and the detail pane. */
export const listHeight = (height: number) => Math.max(height - CHROME, 1);

export interface ReportViewProps {
  report: CostReport;
  state: ReportState;
  /** Called for keys the view can't do itself; returns a new status line, if any. */
  onEffect: (
    effect: Exclude<Effect, undefined>,
    row: Row | undefined,
  ) => string | void;
}

export function ReportView({ report, state, onEffect }: ReportViewProps) {
  const { exit } = useApp();
  const size = useSize();
  const [, redraw] = useState(0);
  const [note, setNote] = useState<string>();
  useEffect(() => setNote(undefined), [report]);
  const page = listHeight(size.height);
  useInput((input, key) => {
    const row = rowsOf(report, state)[here(state).sel];
    const effect = press(state, keyName(input, key), report, page);
    if (effect === "quit") return exit();
    if (effect) setNote(onEffect(effect, row) || undefined);
    redraw((count) => count + 1);
  });

  const screen = here(state);
  const rows = rowsOf(report, state);
  const selected = rows[screen.sel];
  const findings = findingsOf(report);
  const inLibraries = findings.filter((finding) =>
    finding.source?.startsWith("@"),
  ).length;
  const width = size.width;
  const keys = [
    state.stack.length > 1 ? "esc back" : "tab switch",
    "↑↓ move",
    selected?.drill ? "enter open" : "enter source",
    "o source",
    "v profile",
    "q quit",
  ];

  return (
    <Box flexDirection="column" width={width} height={size.height}>
      <Text>
        <Text bold>helix report</Text>
        {`  worst case ${report.totalWorstCaseCommandsPerTick} cmds/tick  `}
        <Text color={findings.length ? "yellow" : "green"}>
          {`${findings.length} warning(s)`}
        </Text>
        {inLibraries ? (
          <Text dimColor>{` (${inLibraries} in libraries)`}</Text>
        ) : null}
      </Text>
      <Text dimColor>{fit(note ?? "", width)}</Text>
      <Text wrap="truncate-end">
        {TABS.map((tab, i) => (
          <Text
            key={tab}
            inverse={tab === screen.tab}
            dimColor={tab !== screen.tab}
          >
            {` ${i + 1} ${tab} `}
          </Text>
        ))}
        {screen.open ? <Text color="cyan">{`  › ${screen.open}`}</Text> : null}
      </Text>
      <Box flexDirection="column" height={page}>
        {rows.length ? null : <Text dimColor> (nothing here)</Text>}
        {rows.slice(screen.top, screen.top + page).map((row, i) => (
          <RowLine key={row.key} row={row} on={screen.top + i === screen.sel} />
        ))}
      </Box>
      <Text dimColor>{"─".repeat(20)}</Text>
      <Text color="cyan" wrap="truncate-end">
        {selected?.detail[0] ?? ""}
      </Text>
      <Text wrap="truncate-end">{selected?.detail[1] ?? ""}</Text>
      <Text dimColor wrap="truncate-end">
        {selected?.source ? `↳ ${selected.source}  ` : ""}
        {selected?.detail[2] ?? ""}
      </Text>
      <Text wrap="truncate-end">
        {keys.map((binding, i) => {
          const [key, ...what] = binding.split(" ");
          return (
            <Text key={binding}>
              {i ? "  " : ""}
              <Text bold>{key}</Text>
              <Text dimColor> {what.join(" ")}</Text>
            </Text>
          );
        })}
      </Text>
    </Box>
  );
}

function RowLine({ row, on }: { row: Row; on: boolean }) {
  return (
    <Text wrap="truncate-end" dimColor={row.library}>
      <Text inverse={on}>{on ? ">" : " "}</Text>
      {row.amount.padStart(16)} {row.drill ? "▸ " : "  "}
      <Text color={row.library ? undefined : "cyan"}>{row.label}</Text>
      {row.note ? <Text dimColor>{`  ${row.note}`}</Text> : null}
    </Text>
  );
}
