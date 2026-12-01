/**
 * One actionbar line per player that every feature adds to, so they stop overwriting each other.
 *
 *   const h = hud(dp);
 *   const fuel = h.meter("fuel", { texture: "pack:font/hud/fuel.png" });
 *   h.gap(1);
 *   const secs = h.number("rocket_secs");
 *   // as a player, each tick it should show:
 *   fuel.fill(ctx, fuelScore, 100);
 *   secs.seconds(ctx, cooldownTicks);
 *   // instead of ctx.title().actionbar(who, msg):
 *   h.flash(ctx, who, Component("Magazine empty"));
 *
 * Meters and numbers show only on the tick they're set, so nothing needs hiding. Parts draw in
 * the order they were registered; messages sit under the meters. Needs no install.
 */
import { Component, Datapack, Selector, text } from "@helix-mc/helix";
import type { FunctionContext, TellrawPart } from "@helix-mc/helix";
import {
  SHOWN,
  meterPart,
  numberPart,
  type HudNumber,
  type Meter,
  type MeterOptions,
} from "./parts";
import { buildTick, type HudState } from "./render";

export type { HudNumber, Meter, MeterOptions } from "./parts";

/** The handle {@link hud} returns. */
export interface Hud {
  /** Adds a meter at the end of the line. Add the sheet with `dp.addAssets`. */
  meter(name: string, opts: MeterOptions): Meter;
  /** Adds a number at the end of the line. */
  number(name: string): HudNumber;
  /** Adds `spaces` 4px spaces at the end of the line. */
  gap(spaces: number): void;
  /** Shows `message` to `who` for `ticks` (default 2s), replacing any message they had. */
  flash(
    ctx: FunctionContext,
    who: Selector,
    message: Component | string,
    ticks?: number,
  ): void;
}

const huds = new WeakMap<Datapack, Hud>();

/** The pack's HUD. */
export function hud(dp: Datapack): Hud {
  const existing = huds.get(dp.root);
  if (existing) return existing;
  const s: HudState = {
    parts: [],
    messages: [],
    msg: dp.objective("hud.msg"),
    msgTicks: dp.objective("hud.msg_t"),
  };
  // Built last, so flash calls from any function body are counted.
  dp.root.onFinalize(() => buildTick(dp, s));
  const h: Hud = {
    meter(name, opts) {
      const [part, meter] = meterPart(dp, name, opts);
      s.parts.push(part);
      return meter;
    },
    number(name) {
      const [part, num] = numberPart(dp.objective(`hud.${name}`));
      s.parts.push(part);
      return num;
    },
    gap(spaces) {
      const pad = text(" ".repeat(spaces));
      s.parts.push({ render: () => pad, clear: () => {} });
    },
    flash(ctx, who, message, ticks = 40) {
      s.messages.push(partsOf(message));
      s.msg.score(who).set(s.messages.length);
      s.msgTicks.score(who).set(ticks);
      ctx.tag().add(who, SHOWN);
    },
  };
  huds.set(dp.root, h);
  return h;
}

function partsOf(message: Component | string): TellrawPart[] {
  const v = typeof message === "string" ? message : message.value;
  if (typeof v === "string") return [text(v)];
  return "parts" in v ? v.parts : [v];
}
