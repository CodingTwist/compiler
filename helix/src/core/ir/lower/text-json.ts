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
export function textJson(part: TellrawPart, ctx?: TextContext): any {
  const json: any = {};

  if (part instanceof Text) {
    json.text = part.text;
  } else if (part instanceof Translate) {
    json.translate = part.key;
  } else if (part instanceof Keybind) {
    json.keybind = part.key;
  } else if (part instanceof Score) {
    json.score = {
      name: renderValue(part.target, needs(ctx, "a score's target").version),
      objective: part.objective.objective,
    };
  } else if (part instanceof SelectorText) {
    const c = codegen(ctx, "a selector");
    json.selector = generateSingleNode(
      part.selector.build(),
      c.datapack,
      c.dispatcher,
    );
  } else if (part instanceof NbtRef) {
    if (!part.path) {
      throw new Error(
        "Cannot display an NBT holder in a text component without a path",
      );
    }
    const c = needs(ctx, "an NBT reference");
    json.nbt = renderValue(part.path, c.version);
    json[part.target.kind] = renderValue(part.target.locator, c.version);
    if (part.parsed) json.interpret = true;
    if (part.joiner) json.separator = textJson(part.joiner, ctx);
  } else {
    throw new Error(`Unknown TellrawPart type: ${part.constructor.name}`);
  }

  // Style keys map 1:1 to text-component fields - spread them straight on.
  Object.assign(json, part.style);
  if (
    part.style.shadow_color !== undefined &&
    ctx !== undefined &&
    !atLeast(ctx.version, "1.21.4")
  )
    throw new Error("shadowColor needs 1.21.4 or later");
  // Before 1.21.5 the keys were camelCase and every payload sat under `value`/`contents`.
  const legacy = ctx !== undefined && !atLeast(ctx.version, "1.21.5");
  if (part.clickEvent) {
    const click = clickJson(part.clickEvent, ctx);
    if (
      part.clickEvent.action === "show_dialog" &&
      (ctx === undefined || !atLeast(ctx.version, "1.21.6"))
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
    const hover = hoverJson(part.hoverEvent, ctx);
    if (legacy)
      json.hoverEvent = { action: hover.action, contents: hover.value };
    else json.hover_event = hover;
  }

  return json;
}

/** A `Component` as its JSON text, a single span or an array of them. */
export function componentString(c: ComponentValue, ctx?: TextContext): string {
  const parts =
    c.value instanceof TellrawText
      ? c.value.parts
      : [typeof c.value === "string" ? new Text(c.value) : c.value];
  const json = parts.map((p) => textJson(p, ctx));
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
};

function clickJson(event: ClickEvent, ctx?: TextContext): any {
  const payload =
    typeof event.value === "string"
      ? event.value
      : (() => {
          const c = codegen(ctx, "a command-node click action");
          return generateSingleNode(
            event.value as any,
            c.datapack,
            c.dispatcher,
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
  const v = event.value;
  let payload: string;
  if (typeof v === "string") payload = v;
  else if (v instanceof FunctionNode && v.namespace)
    payload = `function ${v.namespace}:${v.name}`;
  else
    throw new Error(
      "a dialog button can only run a function; use click.function",
    );
  return {
    type: event.action,
    [CLICK_FIELD[event.action]]: clickPayload(event, payload),
  };
}

function hoverJson(event: HoverEvent, ctx?: TextContext): any {
  return {
    action: "show_text",
    value: event.parts.map((p) => textJson(p, ctx)),
  };
}

function needs(ctx: TextContext | undefined, what: string): TextContext {
  if (!ctx) {
    throw new Error(
      `This text component contains ${what}, which can only be rendered during codegen - ` +
        `build it into a tellraw, or use a plain text(...) span here.`,
    );
  }
  return ctx;
}

/** Like {@link needs}, for parts that render a command: those need the whole datapack. */
function codegen(
  ctx: TextContext | undefined,
  what: string,
): Required<TextContext> {
  const c = needs(ctx, what);
  if (!c.datapack || !c.dispatcher)
    throw new Error(`${what} in text can only be rendered inside a function`);
  return c as Required<TextContext>;
}
