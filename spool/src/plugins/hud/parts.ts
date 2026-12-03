import { Color, Detect, Range, Selector, math } from "@helix-mc/helix";
import type {
  Datapack,
  FunctionContext,
  Objective,
  Score,
  TellrawPart,
} from "@helix-mc/helix";

/** The tag on players with something to draw this tick. */
export const SHOWN = "hud.on";

/** One piece of the HUD line: what it draws and how it clears after drawing. */
export interface Part {
  render(): TellrawPart;
  clear(): void;
}

/** A 16px icon that fills as a value rises; frames 1-9 of a 10-frame font sheet. */
export interface Meter {
  /** Shows the meter 1 (empty) to 9 (full) for `value` out of `max` this tick. An unset value counts as empty. */
  fill(asPlayer: FunctionContext, value: Score, max: number): void;
  /** Shows the meter full when `remaining` is over, filling up while it counts down from `max`. Unset counts as over. */
  cooldown(asPlayer: FunctionContext, remaining: Score, max: number): void;
}

/** A number on the actionbar's baseline. */
export interface HudNumber {
  /** Shows `score` this tick. */
  show(asPlayer: FunctionContext, score: Score): void;
  /** Shows `ticks` as whole seconds, rounded up, this tick; nothing once it reaches 0. */
  seconds(asPlayer: FunctionContext, ticks: Score): void;
}

export interface MeterOptions {
  /** The sheet, e.g. `"pack:font/hud/fuel.png"`: ten 16x16 cells for 0-9, 0 blank but 16 wide. */
  readonly texture: string;
  /** Pixels above the baseline; 16, the most a font allows, clears the armour row. */
  readonly ascent?: number;
}

const shown = () => Selector.self().tags.add(SHOWN);

/** Registers a meter's font and returns the part and the handle. */
export function meterPart(
  dp: Datapack,
  name: string,
  opts: MeterOptions,
): [Part, Meter] {
  const obj = dp.objective(`hud.${name}`);
  const font = `${dp.root.name}:hud_${name}`;
  dp.root.resourceFile("font", `hud_${name}`, {
    providers: [
      {
        type: "bitmap",
        file: opts.texture,
        ascent: opts.ascent ?? 16,
        height: 16,
        chars: ["0123456789"],
      },
    ],
  });
  const frame = () => obj.score(Selector.self());
  const part: Part = {
    // White without a shadow, or the text style tints the glyphs and draws a dark copy behind them.
    render: () => frame().font(font).color(Color.WHITE).shadowColor(0),
    // 0, not reset: the blank frame keeps the meter's width so the layout stays still.
    clear: () => frame().set(0),
  };
  const meter: Meter = {
    fill(asPlayer, value, max) {
      frame().set(1);
      asPlayer.if(Detect.score(value, Range.atLeast(1)), (asPlayerShowing) =>
        math`1 + min(${value}, ${max}) * 8 / ${max}`.into(frame(), asPlayerShowing),
      );
      shown();
    },
    cooldown(asPlayer, remaining, max) {
      frame().set(9);
      asPlayer.if(Detect.score(remaining, Range.atLeast(1)), (asPlayerShowing) =>
        math`9 - min(${remaining}, ${max}) * 8 / ${max}`.into(frame(), asPlayerShowing),
      );
      shown();
    },
  };
  return [part, meter];
}

/** Registers a number and returns the part and the handle. */
export function numberPart(obj: Objective): [Part, HudNumber] {
  const value = () => obj.score(Selector.self());
  // ponytail: a hidden number has no width, so parts after it shift; register numbers last.
  const part: Part = { render: () => value(), clear: () => value().reset() };
  const num: HudNumber = {
    show(_asPlayer, score) {
      value().assign(score);
      shown();
    },
    seconds(asPlayer, ticks) {
      asPlayer.if(Detect.score(ticks, Range.atLeast(1)), (asPlayerShowing) => {
        math`(${ticks} + 19) / 20`.into(value(), asPlayerShowing);
        shown();
      });
    },
  };
  return [part, num];
}
