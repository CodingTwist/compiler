import { Range, ScoreTarget, Selector } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import { DIFFICULTY } from "../../difficulty";
import type { MobParts } from "./parts";
import { onDifficultyFn } from "./summon";

/** `<mob>/wake`: tag the mobs worth running, count them, and sweep orphaned rigs. */
export function wakeBody<S extends string>(
  mob: MobParts<S>,
  asServer: FunctionContext,
): void {
  const self = asServer.self;
  // Stay awake while a gesture's or state's clock runs, so walking away can't freeze it halfway.
  const clocks = mob.def.gestures
    .filter((gesture) => gesture.cooldown !== 0)
    .map((gesture) => mob.cooldowns.get(gesture.name)!);
  if (mob.stateClockObj) clocks.push(mob.stateClockObj);
  const finish = clocks.length
    ? mob.internal("wake_finish", () => {
        self.tags.add(mob.finishingTag);
        self.tags.add(mob.awakeTag);
      })
    : undefined;
  // Mark-and-sweep orphaned rigs: live mobs clear their rig's mark, and anything still marked is removed.
  // ponytail: runs once a second, so a dead mob's rig can linger up to a second.
  mob.rig.markOrphans(asServer);
  // A mob made by an older build gets the current model and difficulty attributes.
  // ponytail: its own NBT (equipment, base attributes) isn't redone, since a merge would also reset health.
  const refresh = mob.internal("refresh", (asMob) => {
    mob.rig.replace(asMob, onDifficultyFn(mob));
    mob.verObj.score(asMob.self).set(mob.version);
  });
  // One scan to reset every mob (and claim its rig), then one per player for the ones near it.
  const one = mob.internal("wake_one", (asMob) => {
    self.tags.remove(mob.awakeTag);
    self.tags.remove(mob.finishingTag);
    asMob.execute()
      .unlessScoreMatches(mob.verObj.score(self), Range.exactly(mob.version))
      .at(self)
      .run(() => refresh.run());
    mob.rig.claim(asMob);
    // ponytail: one line per clock - fine at a handful; a shared "busy" score if a mob grows many.
    for (const obj of clocks) {
      asMob.execute()
        .ifScoreMatches(obj.score(self), Range.atLeast(1))
        .run(() => finish!.run());
    }
  });
  const near = mob.internal("wake_near", () => {
    self.tags.add(mob.awakeTag);
    self.tags.remove(mob.finishingTag);
  });
  asServer
    .execute()
    .as(mob.mobs)
    .run(() => one.run());
  if (mob.def.onDifficulty) watchDifficulty(mob, asServer);
  asServer
    .execute()
    .at(Selector.allPlayers())
    .as(mob.mobs.distance(Range.atMost(mob.def.wakeRange)))
    .run(() => near.run());
  asServer
    .execute()
    .storeResultScore(mob.awakeObj.score(ScoreTarget("#awake")))
    .ifEntity(mob.mobs.tag(mob.awakeTag))
    .done();
  // Rigs no mob claimed above lost their mob.
  mob.rig.sweep(asServer);
}

/** Reruns `on_difficulty` on every live mob when the pack's difficulty changed since last applied. */
function watchDifficulty<S extends string>(
  mob: MobParts<S>,
  asServer: FunctionContext,
): void {
  const applied = mob.awakeObj.score(ScoreTarget("#applied"));
  const rescale = mob.internal("rescale", (asServer) => {
    asServer.execute()
      .as(mob.mobs)
      .run(() => onDifficultyFn(mob)!.run());
    applied.assign(DIFFICULTY, asServer);
  });
  asServer
    .execute()
    .unlessScore(DIFFICULTY, "=", applied)
    .run(() => rescale.run());
}
