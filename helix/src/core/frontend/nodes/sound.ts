import type { FunctionContext } from "../context";
import type { Selector } from "./selector/selector";
import { TreeCommandNode, type CommandPart } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart } from "../../commands/base";
import { Pos } from "../../values/pos";
import type { SoundEvent } from "../../values/sound";
import type { SoundSource } from "../../values/enums";

/** Named arguments for `ctx.playsound` and `sel.playSound`. */
export interface SoundOptions {
  source: SoundSource;
  /** Where it plays. Default `~ ~ ~`. */
  at?: Pos;
  /** Default 1. Above 1 it carries further (16 blocks per 1), not louder. */
  volume?: number;
  /** 0.5 (low) to 2 (high); lower values play as 0.5. Default 1. */
  pitch?: number;
  /** Volume for players out of range. Default 0. */
  minVolume?: number;
}

/**
 * Emits `playsound` for `to` into `ctx`.
 * @internal
 */
export function emitPlaySound(
  asCaller: FunctionContext,
  sound: SoundEvent,
  to: Selector,
  { source, at = Pos.here(), volume, pitch, minVolume }: SoundOptions,
): void {
  to.buildPlayers("playSound");
  const parts: CommandPart[] = [
    litPart("playsound"),
    argPart(sound),
    litPart(source),
    argPart(to),
    argPart(at),
  ];
  // Each trailing argument needs the ones before it.
  if (volume !== undefined || pitch !== undefined || minVolume !== undefined)
    parts.push(argPart(volume ?? 1));
  if (pitch !== undefined || minVolume !== undefined)
    parts.push(argPart(pitch ?? 1));
  if (minVolume !== undefined) parts.push(argPart(minVolume));
  const node = new TreeCommandNode("playsound", {
    effect: Effect.NONE,
    placed: true,
  });
  node.parts = parts;
  asCaller.emit(node);
}
