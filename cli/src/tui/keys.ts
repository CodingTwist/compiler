// Key names and cursor movement shared by every TUI view.
import type { Key } from "ink";

/** A key, by name (`up`, `escape`, `return`, ...) or the character typed. */
export type KeyName = string;

/** A list's cursor: the selected row and the first row on screen. */
export interface Cursor {
  sel: number;
  top: number;
}

/** Names an Ink keypress so views can switch on one string. */
export function keyName(input: string, key: Key): KeyName {
  if (key.upArrow) return "up";
  if (key.downArrow) return "down";
  if (key.leftArrow) return "left";
  if (key.rightArrow) return "right";
  if (key.pageUp) return "pageup";
  if (key.pageDown) return "pagedown";
  if (key.home) return "home";
  if (key.end) return "end";
  if (key.return) return "return";
  if (key.escape) return "escape";
  if (key.backspace || key.delete) return "backspace";
  if (key.tab) return "tab";
  return input;
}

/** Moves the cursor for a movement key; returns false for any other key. */
export function moveCursor(
  cursor: Cursor,
  key: KeyName,
  page: number,
): boolean {
  switch (key) {
    case "up":
    case "k":
      cursor.sel--;
      return true;
    case "down":
    case "j":
      cursor.sel++;
      return true;
    case "pageup":
      cursor.sel -= page;
      return true;
    case "pagedown":
      cursor.sel += page;
      return true;
    case "home":
    case "g":
      cursor.sel = 0;
      return true;
    case "end":
    case "G":
      cursor.sel = Number.MAX_SAFE_INTEGER;
      return true;
  }
  return false;
}

/** Keeps the cursor on a row and scrolls so it stays on screen. */
export function clampCursor(
  cursor: Cursor,
  rowCount: number,
  page: number,
): void {
  cursor.sel = Math.max(0, Math.min(cursor.sel, rowCount - 1));
  if (cursor.sel < cursor.top) cursor.top = cursor.sel;
  if (cursor.sel >= cursor.top + page) cursor.top = cursor.sel - page + 1;
}
