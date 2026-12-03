import { Range, Detect } from "@helix-mc/helix";
import type { Datapack, FunctionContext, FunctionRef } from "@helix-mc/helix";
import type { ResolvedGesture } from "../gesture";
import type { MobParts } from "./parts";

/** Emits a gesture's raise function, its delayed bodies, and its clock. */
export function registerGesture<S extends string>(
  mob: MobParts<S>,
  dp: Datapack,
  gesture: ResolvedGesture<S>,
): void {
  mob.cooldowns.set(gesture.name, dp.objective(`${mob.name}.${gesture.name}`));
  // Delayed bodies get their own function, so the tick pays one call only for mobs mid-swing.
  if (gesture.fireAfter) {
    mob.add(
      `${gesture.name}_hit`,
      mob.fn(`${gesture.name}_hit`, (asMob) =>
        gesture.onFire?.(asMob, dp, mob.handle),
      ),
    );
  }
  if (gesture.onRecover) {
    const body = gesture.onRecover;
    mob.add(
      `${gesture.name}_recover`,
      mob.fn(`${gesture.name}_recover`, (asMob) => body(asMob, dp, mob.handle)),
    );
  }
  mob.add(
    gesture.name,
    mob.fn(
      gesture.name,
      (asMob) => {
        asMob.self.tags.add(mob.gestureTag(gesture));
        if (gesture.cooldown !== 0) mob.cooldown(gesture).set(gesture.cooldown);
        mob.poseMembers(
          asMob,
          undefined,
          gesture,
          gesture.steps[0],
          gesture.rise,
        );
        if (!gesture.fireAfter) gesture.onFire?.(asMob, dp, mob.handle);
      },
      { public: true },
    ),
  );
  // Cooldowns cap how often the gesture's bodies run, which the report can't see.
  if (gesture.when && gesture.cooldown >= 5) {
    for (const fn of [
      gesture.name,
      `${gesture.name}_hit`,
      `${gesture.name}_recover`,
    ]) {
      if (mob.fns.has(fn))
        dp.allowNbtRead(
          mob.fns.get(fn)!,
          `at most once per ${gesture.cooldown}-tick cooldown`,
        );
    }
  }
  // The clock-driven half runs only for a mob whose clock is running.
  if (gesture.cooldown !== 0) {
    const clock = mob.add(
      `${gesture.name}_clock`,
      dp.createFunction(`${gesture.name}_clock`),
    );
    clock.build((asMob) => clockGesture(mob, asMob, gesture));
  }
}

/** `<mob>/<gesture>_clock`: one mob's countdown and everything timed from it. As and at the mob. */
function clockGesture<S extends string>(
  mob: MobParts<S>,
  asMob: FunctionContext,
  gesture: ResolvedGesture<S>,
): void {
  mob.cooldown(gesture).remove(1);
  // A beat on the clock: this mob, exactly `after` polls past its raise.
  const onBeat = (after: number, fn: string) =>
    asMob.if(
      Detect.score(
        mob.cooldown(gesture),
        Range.exactly(gesture.cooldown - after),
      ),
      () => mob.fnRef(fn).run(),
    );
  if (gesture.fireAfter) onBeat(gesture.fireAfter, `${gesture.name}_hit`);
  if (gesture.onRecover)
    onBeat(gesture.recoverAfter, `${gesture.name}_recover`);

  // Sequences step down their own cooldown, so each mob animates independently. Slerp takes
  // the short way, so a sequence just short of a full turn still finishes forwards.
  if (gesture.sequenced) {
    const later = gesture.schedule.slice(1);
    // Steps that repeat a pose (a loop, a swing back) share one function.
    const steps = new Map<string, FunctionRef>();
    const cases = later.map((entry, index) => {
      const last = index === later.length - 1;
      const key = JSON.stringify([entry.orientation, entry.duration, last]);
      if (!steps.has(key))
        steps.set(
          key,
          mob.internal(`${gesture.name}_step_${steps.size + 1}`, (asMob) => {
            mob.poseMembers(
              asMob,
              undefined,
              gesture,
              entry.orientation,
              entry.duration,
            );
            if (last) asMob.self.tags.remove(mob.gestureTag(gesture));
          }),
        );
      return {
        range: Range.exactly(gesture.cooldown - entry.poll),
        fn: steps.get(key)!,
      };
    });
    mob
      .internal(`${gesture.name}_pose`, (asMob) =>
        asMob.dispatchScore(mob.cooldown(gesture), cases),
      )
      .run();
  }
}

/** Every gesture trigger, behind one finishing check: a finishing mob fires nothing new. */
export function triggers<S extends string>(
  mob: MobParts<S>,
  asMob: FunctionContext,
): void {
  const all = mob.def.gestures.filter((gesture) => gesture.when);
  const fire = (
    asMob: FunctionContext,
    gesture: ResolvedGesture<S>,
    guard: boolean,
  ) => {
    const chain = asMob.execute();
    if (guard) chain.unlessEntity(asMob.self.tag(mob.finishingTag));
    if (gesture.cooldown !== 0)
      chain.unlessScoreMatches(mob.cooldown(gesture), Range.atLeast(1));
    gesture.when!(chain);
    chain.run(() => mob.fnRef(gesture.name).run());
  };
  if (all.length === 1) {
    fire(asMob, all[0], true);
  } else if (all.length > 1) {
    const fn = mob.internal("triggers", (asMob) =>
      all.forEach((gesture) => fire(asMob, gesture, false)),
    );
    asMob.if(Detect.noEntity(asMob.self.tag(mob.finishingTag)), () => fn.run());
  }
}
