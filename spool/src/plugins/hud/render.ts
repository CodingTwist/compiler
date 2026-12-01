import { Component, Detect, Range, Selector, text } from "@helix-mc/helix";
import type { Datapack, FunctionContext, Objective, TellrawPart } from "@helix-mc/helix";
import { SHOWN, type Part } from "./parts";

/** The state {@link buildTick} reads; filled in while the pack is authored. */
export interface HudState {
  readonly parts: Part[];
  readonly messages: TellrawPart[][];
  readonly msg: Objective;
  readonly msgTicks: Objective;
}

/** Builds the tick that draws each shown player's line, then clears it for the next tick. */
export function buildTick(dp: Datapack, s: HudState): void {
  const home = dp.root.plugin("hud");
  const draw = home.createFunction("draw").build((ctx) => {
    const self = Selector.self();
    // The empty root keeps its style off the parts after it.
    const line = (extra: TellrawPart[] = []) =>
      Component([text(""), ...s.parts.map((p) => p.render()), ...extra]);
    const left = s.msgTicks.score(self);
    ctx.tag().remove(self, SHOWN);
    ctx
      .if(Detect.score(left, Range.atLeast(1)), (c) => {
        // ponytail: one check per message while one is up; a function tree if there are ever hundreds.
        c.cases(
          s.messages.map(
            (m, i) =>
              [
                Detect.score(s.msg.score(self), Range.exactly(i + 1)),
                (d: FunctionContext) => d.title().actionbar(self, line(m)),
              ] as const,
          ),
        );
        left.remove(1);
        c.tag().add(self, SHOWN);
      })
      .else((c) => c.title().actionbar(self, line()));
    for (const p of s.parts) p.clear();
  });
  home.createFunction("tick", "tick").build((ctx) =>
    ctx
      .execute()
      .as(Selector.allPlayers().tag(SHOWN))
      .run((b) => b.call(draw)),
  );
}
