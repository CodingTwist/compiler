// The profile TUI's screen: header, where you are, the list, and a detail pane for the selected row.
import { Box, Text, useApp, useInput, useStdout } from "ink";
import { useEffect, useState } from "react";
import { share } from "../report/profile.js";
import { here, rowsOf, type Data, type Row, type ViewState } from "./model.js";
import { press, type Effect } from "./nav.js";
import { Crumbs, delta, Detail, fit, heat, RowLine } from "./parts.js";

// Header (3), crumbs and column titles (2), and the detail pane (5).
const CHROME = 3 + 2 + 5;

/** Rows that fit between the header and the detail pane. */
export const listHeight = (height: number) => Math.max(height - CHROME, 1);

export interface AppProps {
  /** The dump on screen and the one before it, for the delta  column. */
  data: { now: Data; prev?: Data };
  status: string;
  state: ViewState;
  /** Called for keys the view can't do itself; returns a new status line, if any. */
  onEffect: (
    effect: Exclude<Effect, undefined>,
    row: Row | undefined,
  ) => string | void;
}

export function App({ data, status, state, onEffect }: AppProps) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [size, setSize] = useState({
    width: stdout.columns ?? 100,
    height: stdout.rows ?? 30,
  });
  const [, redraw] = useState(0);
  const [note, setNote] = useState<string>();
  useEffect(() => {
    const resize = () =>
      setSize({ width: stdout.columns ?? 100, height: stdout.rows ?? 30 });
    stdout.on("resize", resize);
    return () => void stdout.off("resize", resize);
  }, [stdout]);
  // A new status (a new dump, an error) replaces the old note ("opened ...").
  useEffect(() => setNote(undefined), [data, status]);

  const { now: current, prev } = data;
  const page = listHeight(size.height);
  useInput((input, key) => {
    const name = key.upArrow
      ? "up"
      : key.downArrow
        ? "down"
        : key.leftArrow
          ? "left"
          : key.rightArrow
            ? "right"
            : key.pageUp
              ? "pageup"
              : key.pageDown
                ? "pagedown"
                : key.home
                  ? "home"
                  : key.end
                    ? "end"
                    : key.return
                      ? "return"
                      : key.escape
                        ? "escape"
                        : key.backspace || key.delete
                          ? "backspace"
                          : key.tab
                            ? "tab"
                            : input;
    const row = rowsOf(current, state)[here(state).sel];
    const effect = press(state, name, current, page);
    if (effect === "quit") return exit();
    if (effect) setNote(onEffect(effect, row) || undefined);
    redraw((count) => count + 1);
  });

  const screen = here(state);
  const rows = rowsOf(current, state);
  const was = prev && new Map(rowsOf(prev, state).map((row) => [row.key, row.ns]));
  const sel = rows[screen.sel];
  const activity = screen.tab === "activity" && !screen.fn;
  const columns = size.width;
  const avg = current.report.totalNs / Math.max(current.report.ticks, 1);
  const worst = current.report.worstTick;

  return (
    <Box flexDirection="column" width={columns} height={size.height}>
      <Text bold>
        {fit(
          `helix profile  ${current.report.ticks} ticks over ${(current.report.wallNs / 1e9).toFixed(1)}s  (${current.report.mc})`,
          columns,
        )}
      </Text>
      <Text>
        avg{" "}
        <Text
          color={heat(avg)}
        >{`${(avg / 1e6).toFixed(3)} ms ${share(avg)}`}</Text>
        {prev ? (
          <Text>
            {" "}
            ({delta(avg, prev.report.totalNs / Math.max(prev.report.ticks, 1))})
          </Text>
        ) : null}
        {"   worst "}
        <Text
          color={heat(worst.ns)}
        >{`${(worst.ns / 1e6).toFixed(3)} ms ${share(worst.ns)}`}</Text>{" "}
        (tick #{worst.index})
      </Text>
      <Text dimColor>{fit(note ?? status, columns)}</Text>
      <Crumbs d={current} state={state} width={columns} />
      <Text dimColor>
        {activity
          ? `${"avg ms".padStart(9)} ${"peak".padStart(8)} ${"tick".padStart(6)}  ${"ticks".padEnd(13)} what changed`
          : `${"ms".padStart(9)} ${"self".padStart(8)} ${"tick".padStart(6)} ${"Δ ms".padStart(8)} ${"line".padStart(4)}`}
      </Text>
      <Box flexDirection="column" height={page}>
        {rows.length ? null : <Text dimColor> (nothing ran here)</Text>}
        {rows.slice(screen.top, screen.top + page).map((row, i) => (
          <RowLine
            key={row.key}
            d={current}
            r={row}
            screen={screen}
            was={was?.get(row.key)}
            width={columns}
            on={screen.top + i === screen.sel}
            activity={activity}
          />
        ))}
      </Box>
      <Detail d={current} r={sel} state={state} width={columns} />
    </Box>
  );
}
