/**
 * One actionbar line per player that every feature adds to, so they stop overwriting each other.
 *
 *   const screen = hud(dp);
 *   const fuel = screen.meter("fuel", { texture: "pack:font/hud/fuel.png" });
 *   screen.gap(1);
 *   const secs = screen.number("rocket_secs");
 *   // as a player, each tick it should show:
 *   fuel.fill(asPlayer, fuelScore, 100);
 *   secs.seconds(asPlayer, cooldownTicks);
 *   // instead of who.sendActionbar(msg):
 *   screen.flash(asPlayer, who, Component("Magazine empty"));
 *
 * Meters and numbers show only on the tick they're set, so nothing needs hiding; while a message is
 * up they stay until it ends. The actionbar stays on screen for about 3s, so a meter that changes
 * slowly can be set every few ticks instead of every tick. Parts draw in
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
    asPlayer: FunctionContext,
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
  const state: HudState = {
    parts: [],
    messages: [],
    msg: dp.objective("hud.msg"),
    msgTicks: dp.objective("hud.msg_t"),
  };
  // Built last, so flash calls from any function body are counted.
  dp.root.onFinalize(() => buildTick(dp, state));
  const handle: Hud = {
    meter(name, opts) {
      const [part, meter] = meterPart(dp, name, opts);
      state.parts.push(part);
      return meter;
    },
    number(name) {
      const [part, num] = numberPart(dp.objective(`hud.${name}`));
      state.parts.push(part);
      return num;
    },
    gap(spaces) {
      const pad = text(" ".repeat(spaces));
      state.parts.push({ render: () => pad, clear: () => {} });
    },
    flash(_asPlayer, who, message, ticks = 40) {
      state.messages.push(partsOf(message));
      state.msg.score(who).set(state.messages.length);
      state.msgTicks.score(who).set(ticks);
      who.tags.add(SHOWN);
    },
  };
  huds.set(dp.root, handle);
  return handle;
}

function partsOf(message: Component | string): TellrawPart[] {
  const content = typeof message === "string" ? message : message.value;
  if (typeof content === "string") return [text(content)];
  return "parts" in content ? content.parts : [content];
}
