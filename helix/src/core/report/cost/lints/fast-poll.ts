// `fast-poll`: tick work that runs faster than what it reads can change.
import type { Datapack } from "../../../ir/datapack";
import { splitDefName } from "../../../ir/datapack/data";
import { predicateJson } from "../../../ir/lower/predicate";
import { linePeriod } from "../lines";
import type { LineCheck } from "./types";

/** Slowest period a slow-changing predicate may be polled at before it's flagged. */
const SLOW_PREDICATE_MIN_PERIOD = 10;

/** Ids of registered predicates that check light or weather, with what they check. */
export function slowPredicates(dp: Datapack): Map<string, string> {
  const slow = new Map<string, string>();
  for (const [name, predicate] of dp.predicateDefs) {
    const json = JSON.stringify(predicateJson(predicate, dp.version));
    const checks = [
      /"light":/.test(json) && "light",
      /weather_check/.test(json) && "weather",
    ].filter(Boolean);
    if (checks.length === 0) continue;
    const { namespace, path } = splitDefName(dp, name);
    slow.set(`${namespace}:${path}`, checks.join(" and "));
  }
  return slow;
}

/** `fast-poll`: a countdown or a slow-changing predicate checked every tick. */
export function fastPoll(
  { line, i, period, add }: LineCheck,
  slow: Map<string, string>,
): void {
  const every = linePeriod(line, period!);
  const countdown =
    /^execute if score (\S+) (\S+) matches 1\.\. run scoreboard players remove (\S+) (\S+) 1$/.exec(
      line,
    );
  if (
    every === 1 &&
    countdown &&
    countdown[1] === countdown[3] &&
    countdown[2] === countdown[4]
  ) {
    add(
      "fast-poll",
      line,
      i,
      "a countdown taking 1 off every tick: run it every n ticks (`@Every(n)` in twine) and take n off",
    );
    return;
  }
  if (every >= SLOW_PREDICATE_MIN_PERIOD) return;
  for (const match of line.matchAll(/\b(?:if|unless) predicate (\S+)/g)) {
    const checks = slow.get(match[1]);
    if (!checks) continue;
    add(
      "fast-poll",
      line,
      i,
      `\`${match[1]}\` checks ${checks}, which change slowly: poll it every ${SLOW_PREDICATE_MIN_PERIOD}+ ticks, not every ${every}`,
    );
  }
}
