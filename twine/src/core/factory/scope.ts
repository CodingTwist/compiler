// The `ModuleScope` a module's `register` receives.
import { Range } from "@helix-mc/helix";
import type { Datapack, Dimension, Score } from "@helix-mc/helix";
import type { ModuleScope } from "../module.interface";

/**
 * The {@link ModuleScope} passed to `register`: its dimension and a function factory that uses it.
 *
 * `offs` are the switch scores of the module and the modules above it.
 */
export function scopeFor(
  dp: Datapack,
  name: string,
  dimension: Dimension | undefined,
  offs: Score[],
): ModuleScope {
  return {
    name,
    dimension,
    fn(fnName, body, opts) {
      const fn = opts?.public ? dp.public(fnName) : dp.createFunction(fnName);
      const dim = opts?.dimension ?? dimension;
      fn.build((ctx) => {
        if (dim) ctx.execute().in(dim).run(body);
        else body(ctx);
      });
      return fn;
    },
    whenOff(fnName, body) {
      return this.fn(fnName, (ctx) => {
        let none = ctx.execute();
        for (const off of offs)
          none = none.unlessScoreMatches(off, Range.exactly(1));
        none.run((b) => b.return_(0));
        body(ctx);
      });
    },
  };
}
