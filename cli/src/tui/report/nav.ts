// What each key does to the report view's state. Pure, so tests can drive the real keys.
import type { CostReport } from "@helix-mc/helix";
import { clampCursor, moveCursor, type KeyName } from "../keys.js";
import { here, rowsOf, TABS, type ReportState, type Tab } from "./model.js";

/** What the caller must do besides redrawing. */
export type Effect = "quit" | "open" | undefined;

/**
 * Applies one key to `state` in place. `page` is the list height, for page up and down.
 * Enter pushes a screen and Esc pops it, so Esc always undoes the last Enter.
 */
export function press(
  state: ReportState,
  key: KeyName,
  report: CostReport,
  page: number,
): Effect {
  const screen = here(state);
  const rows = rowsOf(report, state);
  // Tabs switch only at the top, so they never hide where Enter went.
  const toTab = (tab: Tab) => {
    if (state.stack.length === 1)
      Object.assign(screen, { tab, sel: 0, top: 0 });
  };
  if (moveCursor(screen, key, page)) {
    clampCursor(screen, rows.length, page);
    return undefined;
  }
  switch (key) {
    case "q":
      return "quit";
    case "o":
      return "open";
    case "return":
    case "right":
    case "l": {
      const row = rows[screen.sel];
      if (!row?.drill) return "open";
      state.stack.push({ tab: screen.tab, open: row.drill, sel: 0, top: 0 });
      break;
    }
    case "escape":
    case "left":
    case "h":
    case "backspace":
      if (state.stack.length > 1) state.stack.pop();
      break;
    case "tab":
      toTab(TABS[(TABS.indexOf(screen.tab) + 1) % TABS.length]);
      break;
    case "1":
    case "2":
    case "3":
      toTab(TABS[Number(key) - 1]);
      break;
  }
  clampCursor(here(state), rowsOf(report, state).length, page);
  return undefined;
}
