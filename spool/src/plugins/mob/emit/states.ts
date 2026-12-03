import { Range, ScoreTarget, Selector, Detect, and } from "@helix-mc/helix";
import type { Datapack } from "@helix-mc/helix";
import type { MobStates } from "../types";
import type { MobParts } from "./parts";
import { byDifficulty } from "./summon";

/** The `mob` handle every author body gets: state switches, the state clock and `byDifficulty`. */
export function stateHandle<S extends string>(mob: MobParts<S>): MobStates<S> {
  return {
    enter: (asMob, stateName) => mob.fnRef(`enter/${stateName}`).run(),
    leave: () => mob.stateObj.score(Selector.self()).set(0),
    byDifficulty: (asMob, body) =>
      byDifficulty(mob, `by_difficulty_${mob.byDifficultyCalls++}`, body).run(),
    get clock() {
      if (!mob.stateClockObj)
        throw new Error(
          `Mob "${mob.name}" has no states - declare them with .states() to use the clock.`,
        );
      return mob.stateClockObj.score(Selector.self());
    },
  };
}

/** Emits `<mob>/enter/<s>`, `<mob>/state/<s>` (and `/done` if timed), and the `<mob>/state` dispatch. */
export function registerStates<S extends string>(
  mob: MobParts<S>,
  dp: Datapack,
): void {
  if (!mob.def.states.size) return;
  const state = mob.stateObj.score(Selector.self());
  const clock = mob.stateClockObj!.score(Selector.self());
  const cases = [...mob.def.states].map(([stateName, def], i) => {
    const idx = i + 1;
    mob.fnRef(`enter/${stateName}`).build((asMob) => {
      state.set(idx);
      // Zeroed for an untimed state too, or a stale count would keep the mob awake in it.
      clock.set(def.polls ?? 0);
      def.onEnter?.(asMob, dp, mob.handle);
    });
    const done =
      def.polls === undefined
        ? undefined
        : mob.internal(`state/${stateName}/done`, (asMob) => {
            def.onDone?.(asMob, dp, mob.handle);
            if (def.then) mob.handle.enter(asMob, def.then);
            else mob.handle.leave(asMob);
          });
    const body = mob.internal(`state/${stateName}`, (asMob) => {
      if (done) clock.remove(1);
      def.tick?.(asMob, dp, mob.handle);
      // Still in this state: a tick that already switched keeps its switch.
      if (done) {
        asMob.if(
          and(
            Detect.score(state, Range.exactly(idx)),
            Detect.score(clock, Range.atMost(0)),
          ),
          () => done.run(),
        );
      }
    });
    return { range: Range.exactly(idx), fn: body };
  });
  if (cases.length === 1) {
    mob.add("state", cases[0].fn);
    return;
  }
  // Dispatch on a copy, so a state that enters a later state doesn't also run it this poll.
  const current = mob.stateObj.score(ScoreTarget(`#${mob.name}_state`));
  mob.add(
    "state",
    mob.internal("state", (asMob) => {
      current.assign(state, asMob);
      asMob.dispatchScore(current, cases);
    }),
  );
}
