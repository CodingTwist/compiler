import { CLOCK_GATE, linePeriod, type PackLines } from "./lines";

/**
 * Finds each function's slowest guaranteed period by walking from the roots through clock
 * gates.
 * An allow covers the allowed function's callees unless they're reached faster elsewhere.
 */
export function cadence(
  pack: PackLines,
  roots: string[],
  allows: Map<string, string> | undefined,
) {
  const period = new Map<string, number>();
  const allowedBy = new Map<string, string | undefined>();
  const work: [string, number, string | undefined][] = roots.map((root) => [
    root,
    1,
    undefined,
  ]);
  while (work.length > 0) {
    const [name, every, inherited] = work.pop()!;
    const allowed = allows?.get(name) ?? inherited;
    const seen = period.get(name);
    // Revisit only for a faster period, or the same one without an allow.
    if (
      seen !== undefined &&
      (seen < every || (seen === every && (!allowedBy.get(name) || allowed)))
    )
      continue;
    period.set(name, every);
    allowedBy.set(name, allowed);
    for (const { callee, guard } of pack.callSites(name)) {
      work.push([callee, linePeriod(guard, every), allowed]);
    }
  }
  return { period, allowedBy };
}

/** Tick functions only called behind `if`/`unless`, so they run at most that often. */
export function guardedFns(
  pack: PackLines,
  roots: string[],
  period: Map<string, number>,
): Set<string> {
  const free = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const name = stack.pop()!;
    if (free.has(name)) continue;
    free.add(name);
    for (const { callee, guard } of pack.callSites(name)) {
      if (!/\b(if|unless)\b/.test(guard.replace(CLOCK_GATE, "")))
        stack.push(callee);
    }
  }
  return new Set([...period.keys()].filter((fn) => !free.has(fn)));
}
