// The pieces of the profile TUI's screen: where you are, one list row, and the detail pane.
import { Text, Box } from "ink";
import { describeChanges, share, TICK_NS } from "../report/profile.js";
import {
  here,
  type Data,
  type Row,
  type Screen,
  type ViewState,
} from "./model.js";

export const ms = (ns: number) => (ns / 1e6).toFixed(3).padStart(8);
export const heat = (ns: number) =>
  ns >= 0.1 * TICK_NS ? "red" : ns >= 0.02 * TICK_NS ? "yellow" : "green";
export const fit = (text: string, width: number) =>
  text.length > width ? `${text.slice(0, Math.max(width - 1, 0))}…` : text;
export const local = (data: Data, fn: string) =>
  fn.startsWith(`${data.ns}:`) ? fn.slice(data.ns.length + 1) : fn;

/** The tabs, then each screen on the stack, so you can see where Esc goes. */
export function Crumbs({
  d,
  state,
  width,
}: {
  d: Data;
  state: ViewState;
  width: number;
}) {
  const screen = here(state);
  const tabs: Screen["tab"][] = d.report.activity.length
    ? ["functions", "commands", "activity"]
    : ["functions", "commands"];
  const label = (entry: Screen, i: number) => {
    if (entry.fn) return local(d, entry.fn);
    const stretch =
      typeof entry.span === "number" ? d.report.activity[entry.span] : undefined;
    if (stretch)
      return `ticks ${stretch.from}–${stretch.to - 1} ${describeChanges(stretch) || "(start)"}`;
    // Alone, the root is already shown by the tabs; under other screens it names where Esc ends.
    const name = state.stack.length > 1 ? entry.tab : "";
    return entry.span === "worst" ? `${name} worst tick`.trim() : name;
  };
  return (
    <Box width={width} overflow="hidden">
      {screen.fn
        ? null
        : tabs.map((tab) => (
            <Text
              key={tab}
              inverse={tab === screen.tab}
              dimColor={tab !== screen.tab}
            >{` ${tab} `}</Text>
          ))}
      <Text wrap="truncate-end">
        {"  "}
        {state.stack.map((entry, i) => (
          <Text
            key={i}
            color={i === state.stack.length - 1 ? "cyan" : undefined}
            dimColor={i < state.stack.length - 1}
          >
            {i ? " › " : ""}
            {label(entry, i)}
          </Text>
        ))}
        {screen.fn && screen.span === "worst" ? (
          <Text dimColor> (worst tick)</Text>
        ) : null}
        {screen.fn ? <Text dimColor>{`  by ${state.order}`}</Text> : null}
      </Text>
    </Box>
  );
}

export function RowLine({
  d,
  r,
  screen,
  was,
  width,
  on,
  activity,
}: {
  d: Data;
  r: Row;
  screen: Screen;
  was?: number;
  width: number;
  on: boolean;
  activity: boolean;
}) {
  const mark = <Text inverse={on}>{on ? ">" : " "}</Text>;
  if (activity)
    return (
      <Text wrap="truncate-end">
        {mark}
        <Text color={heat(r.ns)}>{ms(r.ns)}</Text>{" "}
        <Text color={heat(r.selfNs)}>{ms(r.selfNs)}</Text>{" "}
        <Text color={heat(r.ns)}>{share(r.ns).padStart(6)}</Text>{" "}
        <Text dimColor>{r.fn.padEnd(13)}</Text>{" "}
        <Text color="cyan">{r.text}</Text>
      </Text>
    );
  const room = Math.max(width - 40, 0);
  let body;
  if (screen.fn && r.drill && !r.text.startsWith("→")) {
    // A line that calls a function: the callee is what matters, the command is context.
    const callee = `▸ ${local(d, r.drill)}  `;
    body = (
      <>
        <Text color="cyan">{callee}</Text>
        <Text dimColor>{fit(r.text, Math.max(room - callee.length, 0))}</Text>
      </>
    );
  } else if (screen.fn || screen.tab === "functions") {
    body = (
      <Text color="cyan">{fit(`${r.drill ? "▸ " : "  "}${r.text}`, room)}</Text>
    );
  } else {
    body = (
      <>
        <Text color="cyan">{r.fn}</Text>{" "}
        <Text dimColor>{fit(r.text, Math.max(room - 2 - r.fn.length, 0))}</Text>
      </>
    );
  }
  return (
    <Text wrap="truncate-end">
      {mark}
      <Text color={heat(r.ns)}>{ms(r.ns)}</Text> {ms(r.selfNs)}{" "}
      <Text color={heat(r.ns)}>{share(r.ns).padStart(6)}</Text>{" "}
      {was === undefined ? " ".repeat(8) : delta(r.ns, was, 8)}{" "}
      {String(r.line ?? "").padStart(4)} {body}
    </Text>
  );
}

/** Everything about the selected row, then the keys for where you are. */
export function Detail({
  d,
  r,
  state,
  width,
}: {
  d: Data;
  r: Row | undefined;
  state: ViewState;
  width: number;
}) {
  const screen = here(state);
  const stretch =
    r?.stretch !== undefined ? d.report.activity[r.stretch] : undefined;
  let lines: [string, string, string];
  if (stretch) {
    const hot = stretch.commands[0];
    const ticks = Math.max(stretch.to - stretch.from, 1);
    lines = [
      `ticks ${stretch.from}–${stretch.to - 1} (${ticks} ticks)  peak tick #${stretch.peakTick}: ${ms(stretch.peakNs).trim()} ms`,
      r!.text,
      hot
        ? `hottest: ${hot.fn}${hot.line ? `:${hot.line}` : ""}  ${(hot.selfNs / ticks / 1e6).toFixed(3)} ms/tick  ${hot.command}`
        : "nothing ran",
    ];
  } else if (r) {
    lines = [
      `${r.fn}${r.line ? `:${r.line}` : ""}${r.calls === undefined ? "" : `  ${r.calls.toFixed(2)} calls`}`,
      r.text,
      r.source
        ? `↳ ${r.source}`
        : r.drill
          ? `▸ ${r.drill}`
          : "no TS line (build with debug.sources)",
    ];
  } else lines = ["", "", ""];
  const keys = [
    state.stack.length > 1 ? "esc back" : "",
    "↑↓ move",
    stretch
      ? "enter what ran in it"
      : r?.drill
        ? "enter go into"
        : "enter open source",
    "o open source",
    screen.fn ? "" : "tab list",
    d.report.activity.length ? "a activity" : "",
    "s sort",
    `w ${screen.span === "worst" ? "per tick" : "worst tick"}`,
    typeof screen.span === "number" ? "[ ] stretch" : "",
    "r reload",
    "q quit",
  ].filter(Boolean);
  return (
    <Box flexDirection="column">
      <Text dimColor>{"─".repeat(20)}</Text>
      <Text color="cyan" wrap="truncate-end">
        {lines[0]}
      </Text>
      <Text wrap="truncate-end">{lines[1]}</Text>
      <Text dimColor wrap="truncate-end">
        {lines[2]}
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

/** `+0.012` in red when slower, `-0.012` in green when faster, padded to `n`. */
export function delta(now: number, was: number, width = 0) {
  const deltaMs = (now - was) / 1e6;
  const text = `${deltaMs >= 0 ? "+" : "-"}${Math.abs(deltaMs).toFixed(3)}`.padStart(width);
  return deltaMs > 0.0005 ? (
    <Text color="red">{text}</Text>
  ) : deltaMs < -0.0005 ? (
    <Text color="green">{text}</Text>
  ) : (
    <Text dimColor>{text}</Text>
  );
}
