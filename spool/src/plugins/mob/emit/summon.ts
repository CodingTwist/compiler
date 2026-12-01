import { Pos, Range } from "@helix-mc/helix";
import type { FunctionContext, FunctionRef } from "@helix-mc/helix";
import {
  byDifficulty as dispatchDifficulty,
  type Difficulty,
} from "../../difficulty";
import type { MobParts } from "./parts";

/** Emits `<mob>/summon` */
export function registerSummon<S extends string>(m: MobParts<S>): void {
  const fresh = `${m.name}.new`;
  m.add(
    "summon",
    m.fn(
      "summon",
      (ctx) => {
        // Summoned separately and mounted, so the same rig can ride any mob.
        ctx.summon(m.def.nbt.tagged(m.name, fresh), Pos.rel(0, 0, 0));
        // Just summoned here, so `..1` keeps the scans to nearby chunks.
        const here = Range.atMost(1);
        m.rig.summonOn(
          ctx,
          () => m.mobs.tag(fresh).distance(here).limit(1),
          onDifficultyFn(m),
        );
        m.verObj.score(m.mobs.tag(fresh).distance(here)).set(m.version);
        m.onSummon?.(ctx, () => m.mobs.tag(fresh).distance(here));
        ctx.tag().remove(m.mobs.tag(fresh).distance(here), fresh);
      },
      { public: true },
    ),
  );
}

/** `<mob>/on_difficulty`: the author's {@link MobDef.onDifficulty} for the current level, registered once. */
export function onDifficultyFn<S extends string>(
  m: MobParts<S>,
): FunctionRef | undefined {
  const body = m.def.onDifficulty;
  if (!body) return undefined;
  if (!m.fns.has("on_difficulty"))
    m.add(
      "on_difficulty",
      byDifficulty(m, "on_difficulty", (c, level) => body(c, m.dp, level)),
    );
  return m.fns.get("on_difficulty");
}

/** `<short>` in the mob's group: runs `body` for the pack's difficulty level, built once per level. */
export function byDifficulty<S extends string>(
  m: MobParts<S>,
  short: string,
  body: (ctx: FunctionContext, level: Difficulty) => void,
): FunctionRef {
  return dispatchDifficulty(m.dp, short, body);
}
