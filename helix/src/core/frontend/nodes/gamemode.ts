import type { FunctionContext } from "../context";
import type { Detector } from "../detect";
import type { Selector } from "./selector/selector";
import type { Gamemode } from "../../values/enums";
import { TreeCommandNode } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart } from "../../commands/base";
import { emitInto } from "./item-slot";

/**
 * The game mode of some players.
 *
 *   ctx.if(ctx.self.gamemode.is(Gamemode.ADVENTURE), () => ctx.self.gamemode.set(Gamemode.SURVIVAL));
 */
export class GamemodeRef {
  constructor(readonly target: Selector) {}

  /** `gamemode`. */
  set(mode: Gamemode, ctx?: FunctionContext): this {
    const target = this.target.buildPlayers("gamemode.set");
    const node = new TreeCommandNode("gamemode", { effect: Effect.EDITS });
    node.parts = [litPart("gamemode"), argPart(mode)];
    // The target defaults to the executor, so a bare `@s` is left off.
    if (!target.isBareSelf()) node.parts.push(argPart(this.target));
    emitInto(ctx, "gamemode").emit(node);
    return this;
  }

  /** Holds when any matched entity is in `mode`. */
  is(mode: Gamemode): Detector {
    return (b) => void b.ifEntity(this.target.copy().inGamemode(mode));
  }
}
