/**
 * A scheduled sequence that runs on tagged entities, one tick at a time.
 *
 *   const open = sequence(dp, "open_door", { entities: () => doorMarkers(), tag: "running", timer: TIMER }, (seq) => [
 *     { at: Range.exactly(1), run: startMusic },
 *     { at: Range.atLeast(40), run: (asDoor) => (openDoor(asDoor), seq.finish(asDoor)) },
 *   ]);
 *   open.start(asDoor); // as a door marker
 *
 * Each tick it adds 1 to every running entity's timer, runs the steps whose range matches (as
 * and at the entity), and reschedules itself while any entity is still running.
 */
import { Selector, Time } from "@helix-mc/helix";
import type {
  Datapack,
  FunctionContext,
  FunctionRef,
  Objective,
  Range,
} from "@helix-mc/helix";

/** One step: runs when the entity's timer is in `at` (every tick if left out). */
export interface Step {
  at?: Range;
  /** Narrows which running entities run it. */
  only?: (running: Selector) => Selector;
  /** Runs it as other entities instead. */
  who?: () => Selector;
  /** Whose timer `at` reads (from where `who` stands). Default: the entity itself. */
  timerOf?: () => Selector;
  run: (asCaller: FunctionContext) => void;
}

export interface SequenceOpts {
  /** The entities that may run it. */
  entities: () => Selector;
  /** Marks a running entity. Leave out when `entities` only ever selects running ones. */
  tag?: string;
  /** The per-entity tick counter. */
  timer: Objective;
}

/** The handle {@link sequence} returns. */
export interface Sequence {
  /** The scheduled function. */
  readonly fn: FunctionRef;
  /** The entities currently running it. */
  running(): Selector;
  /** Marks `who` (default `@s`) as running and schedules the next tick. */
  start(asCaller: FunctionContext, who?: Selector): void;
  /** Ends it for `@s`: drops the running tag and clears its timer. */
  finish(asCaller: FunctionContext): void;
}

/**
 * Creates the function `path` in `dp` that runs `steps` on each running entity. Pass `steps` as a
 * function to reach the handle from inside a step, e.g. to call `finish`.
 */
export function sequence(
  dp: Datapack,
  path: string,
  opts: SequenceOpts,
  steps: Step[] | ((seq: Sequence) => Step[]),
): Sequence {
  const running = () =>
    opts.tag ? opts.entities().tag(opts.tag) : opts.entities();
  const fn = dp.getOrCreateFunction(path);
  const seq: Sequence = {
    fn,
    running,
    start(asCaller, who = asCaller.self) {
      if (opts.tag) who.tags.add(opts.tag);
      asCaller.schedule().functionReplace(fn, Time(1));
    },
    finish(asCaller) {
      if (opts.tag) asCaller.self.tags.remove(opts.tag);
      opts.timer.score(asCaller.self).reset();
    },
  };
  fn.build((asServer) => {
    asServer
      .execute()
      .as(running())
      .run(() => opts.timer.score(asServer.self).add(1));
    for (const step of typeof steps === "function" ? steps(seq) : steps) {
      const who = step.who
        ? step.who()
        : step.only
          ? step.only(running())
          : running();
      const chain = asServer.execute().as(who).at(asServer.self);
      if (step.at)
        chain.ifScoreMatches(
          opts.timer.score(step.timerOf ? step.timerOf() : asServer.self),
          step.at,
        );
      chain.run(step.run);
    }
    asServer
      .execute()
      .ifEntity(running())
      .run((asServerRunning) => asServerRunning.schedule().functionReplace(fn, Time(1)));
  });
  return seq;
}
