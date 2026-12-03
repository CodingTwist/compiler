// Collects every build error with the TS line behind it, so one build reports them all.
import type { SourceLoc } from "../debug/sources";

/** One build error: the message, and the author line behind it when sources are tracked. */
export interface BuildProblem {
  message: string;
  source?: SourceLoc;
}

/** Every error from a build, thrown once codegen has finished. */
export class HelixBuildError extends Error {
  constructor(readonly errors: readonly BuildProblem[]) {
    super(
      `${errors.length} build error${errors.length === 1 ? "" : "s"}:\n` +
        errors
          .map((problem) => `  ${problem.message}${problem.source ? `\n    ↳ ${problem.source}` : ""}`)
          .join("\n"),
    );
    this.name = "HelixBuildError";
  }
}

// Kept across builds: a rebuild skips functions already generated, so their errors must stay.
const byPack = new WeakMap<object, Map<string, BuildProblem>>();
// Packs inside `collectErrors`; anywhere else an error throws as usual.
const collecting = new WeakSet<object>();

/** Runs a whole build of `dp`, then throws every error {@link attempt} recorded at once. */
export function collectErrors<T>(dp: object, build: () => T): T {
  if (collecting.has(dp)) return build();
  collecting.add(dp);
  try {
    const out = build();
    throwIfFailed(dp);
    return out;
  } finally {
    collecting.delete(dp);
  }
}

/**
 * Runs `run`; inside {@link collectErrors}, a thrown error is recorded against `dp` (with
 * `source`) and the build goes on.
 */
export function attempt<T>(
  dp: object,
  source: SourceLoc | undefined,
  run: () => T,
): T | undefined {
  try {
    return run();
  } catch (err) {
    if (!collecting.has(dp)) throw err;
    // A nested build that already failed hands its own errors over.
    const problems =
      err instanceof HelixBuildError
        ? err.errors
        : [
            {
              message: err instanceof Error ? err.message : String(err),
              source,
            },
          ];
    let seen = byPack.get(dp);
    if (!seen) byPack.set(dp, (seen = new Map()));
    for (const problem of problems) seen.set(`${problem.message}\0${problem.source ?? ""}`, problem);
    return undefined;
  }
}

/** Throws a {@link HelixBuildError} if any {@link attempt} on `dp` failed. */
function throwIfFailed(dp: object): void {
  const seen = byPack.get(dp);
  if (seen?.size) throw new HelixBuildError([...seen.values()]);
}

/** Whether any {@link attempt} on `dp` has failed so far. */
export function hasErrors(dp: object): boolean {
  return !!byPack.get(dp)?.size;
}
