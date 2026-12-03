// Hand-refined (see HAND_REFINED in scripts/gen-commands.mjs) -- not regenerated.
//
//   asCaller.playsound(SoundEvent.ITEM_CROSSBOW_SHOOT, { source: SoundSource.HOSTILE, volume: 1.2 });
//   asCaller.self.playSound(SoundEvent.UI_BUTTON_CLICK, { source: SoundSource.MASTER });
import { CommandPart, TreeCommandNode } from "../ir/node";
import { Effect } from "../ir/line-info";
import { FunctionContext } from "../frontend/context";
import { CommandBuilder, litPart, argPart } from "./base";
import { Pos, SoundEvent } from "../values";
import { Selector } from "../frontend/nodes/selector";
import { emitPlaySound, type SoundOptions } from "../frontend/nodes/sound";

/** `playsound` */
export class PlaysoundBuilder extends CommandBuilder<TreeCommandNode> {
  ambient(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("ambient"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  block(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("block"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  hostile(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("hostile"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  master(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("master"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  music(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("music"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  neutral(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("neutral"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  player(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("player"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  record(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("record"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  ui(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("ui"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  voice(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("voice"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }

  weather(
    sound: SoundEvent,
    targets?: Selector,
    pos?: Pos,
    volume?: number,
    pitch?: number,
    minVolume?: number,
  ): this {
    this.$set(litPart("playsound"), argPart(sound), litPart("weather"));
    if (targets !== undefined) this.$append(argPart(targets));
    if (pos !== undefined) this.$append(argPart(pos));
    if (volume !== undefined) this.$append(argPart(volume));
    if (pitch !== undefined) this.$append(argPart(pitch));
    if (minVolume !== undefined) this.$append(argPart(minVolume));
    return this;
  }
}

export type { SoundOptions } from "../frontend/nodes/sound";

declare module "../frontend/context" {
  interface FunctionContext {
    /**
     * Plays `sound` to every player in range; options left out take their defaults. For
     * chosen players use `sel.playSound`.
     */
    playsound(sound: SoundEvent, options: SoundOptions): void;
    /** `playsound` - `ctx.playsound()...` */
    playsound(sound?: SoundEvent): PlaysoundBuilder;
  }
}

FunctionContext.prototype.playsound = function (
  this: FunctionContext,
  sound?: SoundEvent,
  options?: SoundOptions,
) {
  if (sound !== undefined && options !== undefined) {
    // An options object built elsewhere slips past the type check.
    if ("to" in options)
      throw new Error(
        "ctx.playsound: no `to` option; use sel.playSound(sound, options) for chosen players",
      );
    emitPlaySound(this, sound, Selector.allPlayers(), options);
    return;
  }
  const node = new TreeCommandNode("playsound", {
    effect: Effect.NONE,
    placed: true,
  });
  this.emit(node);
  const parts: CommandPart[] = [litPart("playsound")];
  if (sound !== undefined) parts.push(argPart(sound));
  node.parts = parts;
  return new PlaysoundBuilder(node);
} as FunctionContext["playsound"];
