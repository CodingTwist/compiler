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
export const fit = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, Math.max(n - 1, 0))}…` : s;
export const local = (d: Data, fn: string) =>
  fn.startsWith(`${d.ns}:`) ? fn.slice(d.ns.length + 1) : fn;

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
  const label = (s: Screen, i: number) => {
    if (s.fn) return local(d, s.fn);
    const a =
      typeof s.span === "number" ? d.report.activity[s.span] : undefined;
    if (a)
      return `ticks ${a.from}–${a.to - 1} ${describeChanges(a) || "(start)"}`;
    // Alone, the root is already shown by the tabs; under other screens it names where Esc ends.
    const name = state.stack.length > 1 ? s.tab : "";
    return s.span === "worst" ? `${name} worst tick`.trim() : name;
  };
  return (
    <Box width={width} overflow="hidden">
      {screen.fn
        ? null
        : tabs.map((t) => (
            <Text
              key={t}
              inverse={t === screen.tab}
              dimColor={t !== screen.tab}
            >{` ${t} `}</Text>
          ))}
      <Text wrap="truncate-end">
        {"  "}
        {state.stack.map((s, i) => (
          <Text
            key={i}
            color={i === state.stack.length - 1 ? "cyan" : undefined}
            dimColor={i < state.stack.length - 1}
          >
            {i ? " › " : ""}
            {label(s, i)}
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
        {keys.map((k, i) => {
          const [key, ...what] = k.split(" ");
          return (
            <Text key={k}>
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
export function delta(now: number, was: number, n = 0) {
  const d = (now - was) / 1e6;
  const s = `${d >= 0 ? "+" : "-"}${Math.abs(d).toFixed(3)}`.padStart(n);
  return d > 0.0005 ? (
    <Text color="red">{s}</Text>
  ) : d < -0.0005 ? (
    <Text color="green">{s}</Text>
  ) : (
    <Text dimColor>{s}</Text>
  );
}
