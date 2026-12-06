// What each key does to the TUI's state. Pure, so tests can drive the real keys.
import { clampCursor, moveCursor, type KeyName } from "../keys.js";
import {
  here,
  rowsOf,
  type Data,
  type Screen,
  type ViewState,
} from "./model.js";

/** What the caller must do besides redrawing. */
export type Effect = "quit" | "open" | "reload" | undefined;

/**
 * Applies one key to `state` in place. `page` is the list height, for page up and down.
 *
 * Every move into something pushes a screen and every way back pops one, so Esc always undoes
 * the last Enter.
 */
export function press(
  state: ViewState,
  key: KeyName,
  data: Data,
  page: number,
): Effect {
  const screen = here(state);
  const rows = rowsOf(data, state);
  const tabs: Screen["tab"][] = data.report.activity.length
    ? ["functions", "commands", "activity"]
    : ["functions", "commands"];
  // Switching tabs only makes sense on a list; inside a function it would hide where you are.
  const toTab = (tab: Screen["tab"]) => {
    if (screen.fn || !tabs.includes(tab)) return;
    Object.assign(screen, { tab, sel: 0, top: 0 });
  };
  if (moveCursor(screen, key, page)) {
    clampCursor(screen, rows.length, page);
    return undefined;
  }
  switch (key) {
    case "q":
      return "quit";
    case "return":
    case "right":
    case "l": {
      const row = rows[screen.sel];
      if (row?.stretch !== undefined)
        state.stack.push({ tab: "functions", span: row.stretch, sel: 0, top: 0 });
      else if (row?.drill)
        state.stack.push({ ...screen, fn: row.drill, sel: 0, top: 0 });
      else return "open";
      break;
    }
    case "escape":
    case "left":
    case "h":
    case "backspace":
      if (state.stack.length > 1) state.stack.pop();
      break;
    case "o":
      return "open";
    case "r":
      return "reload";
    case "f":
      toTab("functions");
      break;
    case "c":
      toTab("commands");
      break;
    case "tab":
      toTab(tabs[(tabs.indexOf(screen.tab) + 1) % tabs.length]);
      break;
    case "a":
      // The activity list is the root's, so it is always one place to come back to.
      if (!data.report.activity.length) break;
      state.stack.length = 1;
      Object.assign(state.stack[0], {
        tab: "activity",
        span: "average",
        sel: 0,
        top: 0,
      });
      break;
    case "s":
      state.order = state.order === "cost" ? "line" : "cost";
      break;
    case "w":
      screen.span = screen.span === "worst" ? "average" : "worst";
      break;
    case "[":
    case "]":
      if (typeof screen.span === "number")
        screen.span = Math.max(
          0,
          Math.min(
            screen.span + (key === "]" ? 1 : -1),
            data.report.activity.length - 1,
          ),
        );
      break;
  }
  clampCursor(here(state), rowsOf(data, state).length, page);
  return undefined;
}
