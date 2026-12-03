import { Pos, Range } from "@helix-mc/helix";
import type { FunctionContext, FunctionRef } from "@helix-mc/helix";
import {
  byDifficulty as dispatchDifficulty,
  type Difficulty,
} from "../../difficulty";
import type { MobParts } from "./parts";

/** Emits `<mob>/summon` */
export function registerSummon<S extends string>(mob: MobParts<S>): void {
  const fresh = `${mob.name}.new`;
  mob.add(
    "summon",
    mob.fn(
      "summon",
      (asCaller) => {
        // Summoned separately and mounted, so the same rig can ride any mob.
        asCaller.summon(mob.def.nbt.tagged(mob.name, fresh), Pos.rel(0, 0, 0));
        // Just summoned here, so `..1` keeps the scans to nearby chunks.
        const here = Range.atMost(1);
        mob.rig.summonOn(
          asCaller,
          () => mob.mobs.tag(fresh).distance(here).limit(1),
          onDifficultyFn(mob),
        );
        mob.verObj.score(mob.mobs.tag(fresh).distance(here)).set(mob.version);
        mob.onSummon?.(asCaller, () => mob.mobs.tag(fresh).distance(here));
        mob.mobs.tag(fresh).distance(here).tags.remove(fresh);
      },
      { public: true },
    ),
  );
}

/** `<mob>/on_difficulty`: the author's {@link MobDef.onDifficulty} for the current level, registered once. */
export function onDifficultyFn<S extends string>(
  mob: MobParts<S>,
): FunctionRef | undefined {
  const body = mob.def.onDifficulty;
  if (!body) return undefined;
  if (!mob.fns.has("on_difficulty"))
    mob.add(
      "on_difficulty",
      byDifficulty(mob, "on_difficulty", (asCallerAtLevel, level) => body(asCallerAtLevel, mob.dp, level)),
    );
  return mob.fns.get("on_difficulty");
}

/** `<short>` in the mob's group: runs `body` for the pack's difficulty level, built once per level. */
export function byDifficulty<S extends string>(
  mob: MobParts<S>,
  short: string,
  body: (asCaller: FunctionContext, level: Difficulty) => void,
): FunctionRef {
  return dispatchDifficulty(mob.dp, short, body);
}
