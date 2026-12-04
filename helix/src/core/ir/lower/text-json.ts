/* eslint-disable @typescript-eslint/no-explicit-any */
import type { CodegenContext } from "../commandhandler";
import { ClickEvent } from "../../frontend/nodes/click";
import { HoverEvent } from "../../frontend/nodes/hover";
import { NbtRef } from "../../frontend/nodes/nbt_ref";
import { Score } from "../../frontend/nodes/score";
import { SelectorText } from "../../frontend/nodes/selector_text";
import { TellrawPart } from "../../frontend/nodes/tellraw_part";
import { TellrawText } from "../../frontend/nodes/tellraw_text";
import { Text } from "../../frontend/nodes/text";
import { Translate } from "../../frontend/nodes/translate";
import { Keybind } from "../../frontend/nodes/keybind";
import { atLeast } from "./since";
import type { ComponentValue } from "../../values/component";
import { generateSingleNode } from "../generate";
import { FunctionNode } from "../node";
import { renderValue } from "./render";

/**
 * What rendering text needs: the version, and for selectors and command clicks the datapack.
 * Data files such as loot functions only have the version.
 */
export type TextContext = Pick<CodegenContext, "version"> &
  Partial<Pick<CodegenContext, "datapack" | "dispatcher">>;

/**
 * A text span as vanilla JSON, for tellraw, signs, books, item names and lore.
 *
 * `ctx` is needed for parts that reference a selector, NBT holder or command; without it
 * they throw.
 */
export function textJson(part: TellrawPart, text?: TextContext): any {
  const json: any = {};

  if (part instanceof Text) {
    json.text = part.text;
  } else if (part instanceof Translate) {
    json.translate = part.key;
  } else if (part instanceof Keybind) {
    json.keybind = part.key;
  } else if (part instanceof Score) {
    json.score = {
      name: renderValue(part.target, needs(text, "a score's target").version),
      objective: part.objective.objective,
    };
  } else if (part instanceof SelectorText) {
    const codegenText = codegen(text, "a selector");
    json.selector = generateSingleNode(
      part.selector.build(),
      codegenText.datapack,
      codegenText.dispatcher,
    );
  } else if (part instanceof NbtRef) {
    if (!part.path) {
      throw new Error(
        "Cannot display an NBT holder in a text component without a path",
      );
    }
    const resolved = needs(text, "an NBT reference");
    json.nbt = renderValue(part.path, resolved.version);
    json[part.target.kind] = renderValue(part.target.locator, resolved.version);
    if (part.parsed) json.interpret = true;
    if (part.joiner) json.separator = textJson(part.joiner, text);
  } else {
    throw new Error(`Unknown TellrawPart type: ${part.constructor.name}`);
  }

  // Style keys map 1:1 to text-component fields - spread them straight on.
  Object.assign(json, part.style);
  if (
    part.style.shadow_color !== undefined &&
    text !== undefined &&
    !atLeast(text.version, "1.21.4")
  )
    throw new Error("shadowColor needs 1.21.4 or later");
  // Before 1.21.5 the keys were camelCase and every payload sat under `value`/`contents`.
  const legacy = text !== undefined && !atLeast(text.version, "1.21.5");
  if (part.clickEvent) {
    const click = clickJson(part.clickEvent, text);
    if (
      part.clickEvent.action === "show_dialog" &&
      (text === undefined || !atLeast(text.version, "1.21.6"))
    )
      throw new Error("click.dialog needs 1.21.6 or later");
    if (legacy)
      json.clickEvent = {
        action: click.action,
        value: String(click[CLICK_FIELD[part.clickEvent.action]]),
      };
    else json.click_event = click;
  }
  if (part.hoverEvent) {
    const hover = hoverJson(part.hoverEvent, text);
    if (legacy)
      json.hoverEvent = { action: hover.action, contents: hover.value };
    else json.hover_event = hover;
  }

  return json;
}

/** A `Component` as its JSON text, a single span or an array of them. */
export function componentString(component: ComponentValue, text?: TextContext): string {
  const parts =
    component.value instanceof TellrawText
      ? component.value.parts
      : [typeof component.value === "string" ? new Text(component.value) : component.value];
  const json = parts.map((part) => textJson(part, text));
  return JSON.stringify(json.length === 1 ? json[0] : json);
}

/**
 * Which field holds each click action's payload. Since 1.21.5 each action has its own key;
 * the wrong key gives a link that does nothing.
 */
const CLICK_FIELD: Record<ClickEvent["action"], string> = {
  run_command: "command",
  suggest_command: "command",
  open_url: "url",
  copy_to_clipboard: "value",
  show_dialog: "dialog",
  change_page: "page",
  "dynamic/run_command": "template",
};

function clickJson(event: ClickEvent, text?: TextContext): any {
  if (event.action === "dynamic/run_command")
    throw new Error("click.macro only works on a dialog button, not in text");
  const payload =
    typeof event.value === "string"
      ? event.value
      : (() => {
          const codegenText = codegen(text, "a command-node click action");
          return generateSingleNode(
            event.value as any,
            codegenText.datapack,
            codegenText.dispatcher,
          );
        })();
  return {
    action: event.action,
    [CLICK_FIELD[event.action]]: clickPayload(event, payload),
  };
}

/** A page number is an int since 1.21.5; every other payload is a string. */
const clickPayload = (event: ClickEvent, payload: string): string | number =>
  event.action === "change_page" ? Number(payload) : payload;

/**
 * A click event as a dialog action, `{ type, <payload> }`.
 *
 * Data files are written without codegen, so a command click must be a `click.function`.
 */
export function dialogActionJson(event: ClickEvent): unknown {
  const value = event.value;
  let payload: string;
  if (typeof value === "string") payload = value;
  else if (value instanceof FunctionNode && value.namespace)
    payload = `function ${value.namespace}:${value.name}`;
  else
    throw new Error(
      "a dialog button can only run a function; use click.function",
    );
  return {
    type: event.action,
    [CLICK_FIELD[event.action]]: clickPayload(event, payload),
  };
}

function hoverJson(event: HoverEvent, text?: TextContext): any {
  return {
    action: "show_text",
    value: event.parts.map((part) => textJson(part, text)),
  };
}

function needs(text: TextContext | undefined, what: string): TextContext {
  if (!text) {
    throw new Error(
      `This text component contains ${what}, which can only be rendered during codegen - ` +
        `build it into a tellraw, or use a plain text(...) span here.`,
    );
  }
  return text;
}

/** Like {@link needs}, for parts that render a command: those need the whole datapack. */
function codegen(
  text: TextContext | undefined,
  what: string,
): Required<TextContext> {
  const resolved = needs(text, what);
  if (!resolved.datapack || !resolved.dispatcher)
    throw new Error(`${what} in text can only be rendered inside a function`);
  return resolved as Required<TextContext>;
}
