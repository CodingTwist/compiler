import { Range, Detect } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import { triggers } from "./gestures";
import type { MobParts } from "./parts";

/** `<mob>/tick_one`: everything one awake mob does per poll, as it, at it. */
export function tickOneBody<S extends string>(
  mob: MobParts<S>,
  asMob: FunctionContext,
): void {
  // Yours first: it decides what the gestures' triggers and the yaw copy then see.
  if (mob.def.tick) mob.fnRef("on_tick").run();
  // Then the state, if any: one check for a mob in none.
  if (mob.def.states.size) {
    asMob.if(
      Detect.score(mob.stateObj.score(asMob.self), Range.atLeast(1)),
      () => mob.fnRef("state").run(),
    );
  }
  for (const gesture of mob.def.gestures) {
    // The fall is emitted before the trigger, or a gesture started this tick would end immediately.
    if (!gesture.sequenced) {
      mob.poseMembers(
        asMob,
        asMob.self.tag(mob.gestureTag(gesture)),
        gesture,
        undefined,
        gesture.fall,
      );
      asMob.self
        .tag(mob.gestureTag(gesture))
        .tags.remove(mob.gestureTag(gesture));
    }
    if (gesture.cooldown !== 0) {
      asMob.if(Detect.score(mob.cooldown(gesture), Range.atLeast(1)), () =>
        mob.fnRef(`${gesture.name}_clock`).run(),
      );
    }
  }
  triggers(mob, asMob);
  mob.rig.face(asMob);
  if (mob.def.relay) mob.rig.relayHits(asMob, mob.def.relay);
}
