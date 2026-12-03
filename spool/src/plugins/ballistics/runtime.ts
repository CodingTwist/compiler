import {
  Datapack,
  EntityType,
  Pos,
  Range,
  ScoreTarget,
  ScoreVec3,
  Selector,
  math,
  Detect,
} from "@helix-mc/helix";
import type { FunctionContext, FunctionRef, Score } from "@helix-mc/helix";
import { DEFAULT_SHELL, shellFuse, summonShell } from "./shell";
import { trajectoryBasis } from "./physics";
import { MOTION_AXIS_LIMIT } from "./projectiles";
import { OBJECTIVE, POS_SCALE, V_SCALE } from "./constants";
import { resolveShotOptions, type RuntimeShotOptions } from "./options";
import type { ShellSpec } from "./shell";
import { targetVelocity } from "./tracking";

export type { RuntimeShotOptions } from "./options";

/**
 * Emits the in-game solver as scoreboard maths, then a `/summon` with that `Motion`.
 * See `options.ts`.
 */
export function defineRuntimeShot(
  dp: Datapack,
  name: string,
  opts: RuntimeShotOptions = {},
): FunctionRef {
  const { from, to, profile, ticks } = resolveShotOptions(opts);

  // The same basis the compile-time solver inverts - sampled at the one chosen tick.
  const { dragBasis, dragBasisY, gravityBasis } = trajectoryBasis(
    profile,
    ticks,
  );
  const dragFixed = Math.round(dragBasis[ticks] * POS_SCALE);
  const dragFixedY = Math.round(dragBasisY[ticks] * POS_SCALE);
  const gravityFixed = Math.round(gravityBasis[ticks] * POS_SCALE);
  if (dragFixed <= 0 || dragFixedY <= 0)
    throw new Error(
      `ballistics: dragBasis(${ticks}) is not positive - no shot exists.`,
    );

  const objective = dp.objective(OBJECTIVE);
  const scoreFor = (holder: string): Score =>
    objective.score(ScoreTarget(holder));
  /** The launch velocity being solved for, the launcher's position, the target's velocity. */
  const velocity = ScoreVec3.from((axis) => scoreFor(`#v${axis}`));
  const launcherPos = ScoreVec3.from((axis) => scoreFor(`#p${axis}`));
  const targetVel = ScoreVec3.from((axis) => scoreFor(`#l${axis}`));

  // Velocity objectives read against the *target* - one row per tracked player.
  const tracker = opts.lead ? targetVelocity(dp) : undefined;
  const lead =
    tracker && ScoreVec3.from((_, i) => tracker.vel[i].score(ScoreTarget(to)));

  const fuse = shellFuse(opts, profile, ticks);
  const shotTag = `${dp.name}.shot`;
  const shellSpec = { motion: [0, 0, 0], fuse, tags: [shotTag] } as const;
  const shotType = shellType(dp, opts, shellSpec);
  // A function because selectors change in place.
  const shotSelector = () => {
    const sel = Selector.allEntities().tag(shotTag).limit(1);
    return shotType ? sel.type(shotType) : sel;
  };
  // `motion` is zeroed rather than omitted: `store ... entity Motion[i]` below needs the
  // list to already exist.
  let spawnShell = (asLauncher: FunctionContext) =>
    summonShell(asLauncher, Pos.here(), { shell: opts.shell, ...shellSpec });

  // Custom shell, see `shellFunction`.
  if (typeof opts.shellFunction === "function") {
    const build = opts.shellFunction;
    spawnShell = (asLauncher) => build(asLauncher, shellSpec);
  } else if (opts.shellFunction) {
    if (dp.functionRef(dp.functionName(opts.shellFunction, { public: true })))
      throw new Error(
        `ballistics: shellFunction "${opts.shellFunction}" already exists - ` +
          `each shot needs its own (the fuse baked into it is that shot's flight time).`,
      );
    const shellFn = dp.public(opts.shellFunction);
    shellFn.build(spawnShell);
    spawnShell = () => shellFn.run();
  }

  const shotFn = dp.createFunction(name);
  shotFn.build((asCaller) => {
    if (tracker) {
      // Shooting at someone enrols them in tracking, so only targeted players cost
      // anything.
      // ponytail: the first shot of an engagement doesn't lead. Call `enroll` earlier if it
      // must.
      asCaller
        .execute()
        .at(from)
        .as(to)
        .run(() => tracker.enroll.run());
    }

    // `at from` so `to` resolves from the thrower, not wherever the function runs.
    velocity.scaled(POS_SCALE).set(to.pos, { at: from, ctx: asCaller });
    // Their current velocity, for the `+ vel * ticks` lead term below.
    if (lead)
      // `at from` again - the velocity is read off the same entity `to` just resolved to.
      lead.components.forEach((vel, axis) =>
        asCaller
          .execute()
          .at(from)
          .run((asCallerAtLauncher) =>
            targetVel.components[axis].assign(vel, asCallerAtLauncher),
          ),
      );
    launcherPos.scaled(POS_SCALE).set(from.pos, { ctx: asCaller });

    // Per axis: v = (target + vel*ticks - launcher - gravityBasis) * V_SCALE / dragBasis
    //
    // Multiply before dividing, since integer division would floor most of it away.
    const leadTicks =
      typeof opts.lead === "object" ? math`${ticks} * ${opts.lead}` : ticks;
    const displacement = (axis: 0 | 1 | 2) =>
      lead
        ? math`${velocity.components[axis]} + ${targetVel.components[axis]} * ${leadTicks} - ${launcherPos.components[axis]}`
        : math`${velocity.components[axis]} - ${launcherPos.components[axis]}`;

    const drop = gravityFixed
      ? math`${displacement(1)} - ${gravityFixed}`
      : displacement(1);
    math`${displacement(0)} * ${V_SCALE} / ${dragFixed}`.into(
      velocity.x,
      asCaller,
    );
    math`${drop} * ${V_SCALE} / ${dragFixedY}`.into(velocity.y, asCaller);
    math`${displacement(2)} * ${V_SCALE} / ${dragFixed}`.into(
      velocity.z,
      asCaller,
    );

    // Vanilla zeroes a Motion axis past +/-10, which would drop the shot on the thrower.
    // Return 0 instead.
    const limit = MOTION_AXIS_LIMIT * V_SCALE;
    for (const axis of velocity.components) {
      asCaller.if(
        Detect.notScore(axis, new Range(-limit, limit)),
        (asCallerOutOfRange) => asCallerOutOfRange.return_(0),
      );
    }

    asCaller.execute().at(from).run(spawnShell);
    shotSelector().motion.set(velocity.scaled(V_SCALE));
    shotSelector().tags.remove(shotTag);
    asCaller.return_(1);
  });
  return shotFn;
}

/** The type the shot is summoned as, or `undefined` for a callback shell with no `shellTypes`. */
function shellType(
  dp: Datapack,
  opts: RuntimeShotOptions,
  spec: ShellSpec,
): EntityType | undefined {
  if (typeof opts.shellFunction !== "function")
    return EntityType((opts.shell ?? DEFAULT_SHELL)(spec).entity);
  const types = opts.shellTypes ?? [];
  if (types.length <= 1) return types[0];
  // Shared by every runtime shot in the pack, so it holds all their types.
  return dp.entityTypeTag("ballistics/shot", types);
}
