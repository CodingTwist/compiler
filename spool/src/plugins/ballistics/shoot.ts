import { EntityAnchor, Path, Pos, ScoreVec3, Selector, math } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type { ShellFactory } from "./shell";

const DEG = Math.PI / 180;

/** Options for {@link shoot}. */
export interface ShootOptions {
  /** The projectile's NBT; spread the spec in, so it carries the tag `onShot` finds it by. */
  readonly shell: ShellFactory;
  /** Launch speed in blocks per tick. */
  readonly speed: number;
  /** Runs once the projectile flies, with `shot` selecting it: for NBT copied in from the shooter, like an arrow's `weapon`. */
  onShot?(shot: Selector, ctx: FunctionContext): void;
}

/**
 * Fires a projectile from `@s`'s eyes along where `@s` looks, owned by `@s`.
 *
 *   shoot(ctx, { shell: (s) => Arrow({ ...s, crit: true }), speed: 3.15 });
 *
 * Works out the motion from the look angles, since positions overflow a score far from 0 0 0.
 * Motion is kept in thousandths of a block. Needs 1.21.2+ for `rotate`.
 */
export function shoot(
  ctx: FunctionContext,
  { shell, speed, onShot }: ShootOptions,
): void {
  const tag = "ballistics.new_shot";
  // A function because selectors change in place.
  const shot = () => Selector.allEntities().tag(tag).limit(1);
  const self = Selector.self();
  ctx.allow(
    "repeated-selector",
    "finds the one new shot by tag, once per shot",
  );

  // Vanilla shoots from 0.1 below the eyes.
  ctx
    .execute()
    .anchored(EntityAnchor.EYES)
    .positioned(Pos.local(0, 0, 0))
    .run((b) =>
      b.summon(shell({ motion: [0, 0, 0], tags: [tag] }), Pos.rel(0, -0.1, 0)),
    );

  // The look is copied onto the projectile and read back from there: reading a player's NBT saves the whole player.
  ctx
    .execute()
    .rotatedAs(self)
    .run((b) => void b.rotate(shot(), Pos.rel(0, 0)));
  const [yaw, pitch] = [0, 1].map((axis) => {
    const angle = ctx.let().scaled(1000);
    angle.readEntity(shot(), Path.Entity.Rotation.index(axis), ctx);
    return angle;
  });
  const motion = ScoreVec3.from(() => ctx.let()).scaled(1000);
  math`vec(-sin(${yaw} * ${DEG}) * cos(${pitch} * ${DEG}) * ${speed}, -sin(${pitch} * ${DEG}) * ${speed}, cos(${yaw} * ${DEG}) * cos(${pitch} * ${DEG}) * ${speed})`.into(
    motion,
    ctx,
  );
  motion.storeEntity(shot(), Path.Entity.Motion, "double", { ctx });
  // A projectile only turns toward its motion a fifth of the way each tick, so it must start
  // facing it. Projectiles measure both angles the opposite way to players.
  yaw.storeEntity(shot(), Path.Entity.Rotation.index(0), "float", -1, ctx);
  pitch.storeEntity(shot(), Path.Entity.Rotation.index(1), "float", -1, ctx);
  ctx
    .entity(shot())
    .set(Path.Projectile.Owner, ctx.entity(self).at(Path.Entity.UUID));
  onShot?.(shot(), ctx);
  ctx.tag().remove(shot(), tag);
}
