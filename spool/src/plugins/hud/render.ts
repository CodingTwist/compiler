import { Component, Detect, Range, Selector, text } from "@helix-mc/helix";
import type { Datapack, Objective, TellrawPart } from "@helix-mc/helix";
import { SHOWN, type Part } from "./parts";

/** The state {@link buildTick} reads; filled in while the pack is authored. */
export interface HudState {
  readonly parts: Part[];
  readonly messages: TellrawPart[][];
  readonly msg: Objective;
  readonly msgTicks: Objective;
}

/** Builds the tick that draws each shown player's line, then clears it unless a message is up. */
export function buildTick(dp: Datapack, state: HudState): void {
  const home = dp.root.plugin("hud");
  const draw = home.createFunction("draw").build((asPlayer) => {
    const self = Selector.self();
    // The empty root keeps its style off the parts after it.
    const line = (extra: TellrawPart[] = []) =>
      Component([
        text(""),
        ...state.parts.map((part) => part.render()),
        ...extra,
      ]);
    const left = state.msgTicks.score(self);
    self.tags.remove(SHOWN);
    asPlayer
      .if(Detect.score(left, Range.atLeast(1)), (asPlayerFlashing) => {
        // ponytail: one check per message while one is up; a function tree if there are ever hundreds.
        asPlayerFlashing.cases(
          state.messages.map(
            (message, i) =>
              [
                Detect.score(state.msg.score(self), Range.exactly(i + 1)),
                () => self.sendActionbar(line(message)),
              ] as const,
          ),
        );
        left.remove(1);
        self.tags.add(SHOWN);
      })
      .else(() => {
        self.sendActionbar(line());
        // Only a plain draw clears, so meters set every few ticks stay up under a message.
        for (const part of state.parts) part.clear();
      });
  });
  home.createFunction("tick", "tick").build((asPlayer) =>
    Selector.allPlayers()
      .tag(SHOWN)
      .forEach(() => draw.run(), { at: false }),
  );
}
