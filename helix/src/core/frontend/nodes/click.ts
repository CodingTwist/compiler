import { ASTNode } from "../../ir/node";
// Type-only, or it would close the command-file import cycle.
import type { FunctionRef, MacroFn } from "../../function_ref";
import type { Dialog } from "../../values/resource.generated";

export type ClickAction =
  | "run_command"
  | "suggest_command"
  | "open_url"
  | "copy_to_clipboard"
  | "show_dialog"
  | "change_page"
  | "dynamic/run_command";

export class ClickEvent {
  constructor(
    public readonly action: ClickAction,
    public readonly value: ASTNode | string,
  ) {}
}

export const click = {
  command: (node: ASTNode): ClickEvent => new ClickEvent("run_command", node),
  /** Runs `function <fn>`. Non-op players can't; give them a trigger instead. */
  function: (fn: FunctionRef): ClickEvent =>
    new ClickEvent("run_command", fn.node),
  suggest: (text: string): ClickEvent =>
    new ClickEvent("suggest_command", text),
  url: (url: string): ClickEvent => new ClickEvent("open_url", url),
  copy: (text: string): ClickEvent => new ClickEvent("copy_to_clipboard", text),
  /** Opens `dialog` for the player who clicks; 1.21.6+. */
  dialog: (dialog: Dialog): ClickEvent =>
    new ClickEvent("show_dialog", dialog.render()),
  /**
   * Dialog buttons only: runs the macro `fn` with the dialog's inputs as its args, so each
   * input's `key` must be one of the macro's arg names.
   */
  macro: (fn: MacroFn): ClickEvent =>
    new ClickEvent(
      "dynamic/run_command",
      `function ${fn.render()} {${[...fn.params].map((key) => `${key}:"$(${key})"`).join(",")}}`,
    ),
  /** Turns a written book to `page`, counting from 1. */
  page: (page: number): ClickEvent =>
    new ClickEvent("change_page", String(page)),
};
