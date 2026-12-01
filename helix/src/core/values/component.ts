import { LoweredValue } from "./value";
import { TellrawPart } from "../frontend/nodes/tellraw_part";
import { TellrawText } from "../frontend/nodes/tellraw_text";

/**
 * A text component from a string or a `tellraw`-style part.
 *
 *   Component("hi")                          -> '{"text":"hi"}'
 *   Component(text("hi").bold())             -> '{"text":"hi","bold":true}'
 *   Component([text("a"), text("b")])        -> '[{"text":"a"},{"text":"b"}]'
 *
 * A part referencing a selector, score or command (`onClick`, `Score`, `SelectorText`,
 * `NbtRef`) only resolves inside a command, where codegen has a context.
 */
export class ComponentValue extends LoweredValue {
  constructor(readonly value: string | TellrawPart | TellrawText) {
    super();
  }
}

export type Component = ComponentValue;

/** A text component from a string or a styled part, e.g. `Component(text("hi").bold())`. */
export const Component = (
  value: string | TellrawPart | TellrawPart[] | TellrawText,
): ComponentValue =>
  new ComponentValue(Array.isArray(value) ? new TellrawText(value) : value);
