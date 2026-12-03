// What a line can do to entities, following the functions it calls.
import type { Datapack } from "../../ir/datapack";
import { Effect, staysPut, worst, type LineInfo } from "../../ir/line-info";

/** What a line can do to entities, and whether it stays on `@s` or its position, counting what it calls. */
export interface Reach {
  effect: Effect;
  local: boolean;
  placed: boolean;
}

export type ReachOf = (info: LineInfo) => Reach;

/** Returns the {@link Reach} of a line, following the functions it calls. */
export function reaches(dp: Datapack): ReachOf {
  const memo = new Map<string, Reach>();
  // Depth of each function still being visited, to spot recursion.
  const visiting = new Map<string, number>();

  /** Reach of `name`, and the shallowest visiting function it reached back to. */
  const visit = (name: string): [Reach, number] => {
    const known = memo.get(name);
    if (known) return [known, Infinity];
    const depth = visiting.get(name);
    if (depth !== undefined)
      return [{ effect: Effect.NONE, local: true, placed: true }, depth];
    const infos = dp.lineInfo.get(name);
    // A call we can't read might do anything.
    if (!infos)
      return [{ effect: Effect.MOVES, local: false, placed: false }, Infinity];

    const own = visiting.size;
    visiting.set(name, own);
    let low = Infinity;
    const reach = infos.reduce<Reach>(
      (acc, info) => {
        const [lineReach, lineLow] = combine(info);
        low = Math.min(low, lineLow);
        return {
          effect: worst(acc.effect, lineReach.effect),
          local: acc.local && lineReach.local,
          // A called line's own clauses run in the caller's place too.
          placed: acc.placed && lineReach.placed && staysPut(info.clauses),
        };
      },
      { effect: Effect.NONE, local: true, placed: true },
    );
    visiting.delete(name);
    // Inside a loop through a caller, the result is missing that caller's lines.
    if (low >= own) memo.set(name, reach);
    return [reach, low];
  };

  /** A line's own reach joined with its callees'. */
  const combine = (info: LineInfo): [Reach, number] => {
    let reach: Reach = {
      effect: info.effect,
      local: info.local,
      placed: info.placed,
    };
    let low = Infinity;
    for (const callee of info.calls) {
      const [calleeReach, calleeLow] = visit(callee);
      reach = {
        effect: worst(reach.effect, calleeReach.effect),
        local: reach.local && calleeReach.local,
        placed: reach.placed && calleeReach.placed,
      };
      low = Math.min(low, calleeLow);
    }
    return [reach, low];
  };

  return (info) => combine(info)[0];
}
