// Runs each plugin's tick from the root tick, once, while any module that used it is on.
import { Range, ScoreTarget } from "@helix-mc/helix";
import type { Datapack, FunctionContext, FunctionRef } from "@helix-mc/helix";
import type { ModuleRef } from "../module.interface";
import type { GateCheck } from "./switches";
import type { PluginTick } from "./tick-owners";

/**
 * Emits each plugin's tick into `ctx` as `twine/plugin/<name>`, behind its users' switches and areas.
 *
 * Its own function, not part of a user's tick, so reports and profiles show it as the plugin's.
 */
export function emitPluginTicks(
  dp: Datapack,
  plugins: PluginTick[],
  chainsOf: (ref: ModuleRef) => GateCheck[][],
  ctx: FunctionContext,
): void {
  const one = Range.exactly(1);
  for (const { name, ticks, users } of plugins) {
    // One line per path to each user; with several, a latch lets only the first one that is on through.
    const gates = users.flatMap(chainsOf);
    const ran =
      gates.length > 1
        ? dp.objective("twine.ran").score(ScoreTarget(`#${name}`))
        : undefined;
    const fn: FunctionRef = dp.root
      .group("twine")
      .createFunction(`plugin/${name}`);
    fn.build((c) => {
      ran?.set(1);
      for (const t of ticks) c.call(t);
    });
    if (gates.some((g) => !g.length)) {
      ctx.call(fn);
      continue;
    }
    ran?.set(0);
    for (const checks of gates) {
      let run = ctx.execute();
      // Outermost first, as the tick tree nests them.
      for (const { score, blockedAt1 } of [...checks].reverse())
        run = blockedAt1
          ? run.unlessScoreMatches(score, one)
          : run.ifScoreMatches(score, one);
      if (ran) run = run.unlessScoreMatches(ran, one);
      run.run((b) => b.call(fn));
    }
  }
}
