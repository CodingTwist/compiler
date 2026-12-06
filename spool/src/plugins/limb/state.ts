// The limb's scores: per-leg feet on the body, scratch vectors for the solve.
import { Objective, ScoreTarget, ScoreVec3, Selector, Unit } from "@helix-mc/helix";
import type { Datapack, Score } from "@helix-mc/helix";
import { locator } from "../locator";
import type { LimbOptions } from "./types";

/** Everything the limb's builders share. */
export type LimbState = ReturnType<typeof createState>;

/** Creates the objectives and scratch slots. */
export function createState(dp: Datapack, opts: LimbOptions) {
  const { name } = opts;
  const objectives: Objective[] = [];
  const obj = (short: string) => {
    const objective = new Objective(`${name}.${short}`);
    objectives.push(objective);
    return objective;
  };
  const onSelf = (short: string, scale: number) =>
    obj(short).score(Selector.self()).scaled(scale);
  const selfVec = (short: string) =>
    ScoreVec3.from((axis) => obj(`${short}${axis}`).score(Selector.self())).scaled(
      Unit.MM,
    );
  const work = obj("work");
  const scalar = (short: string, scale: number = Unit.MM): Score =>
    work.score(ScoreTarget(`#${short}`)).scaled(scale);
  const vector = (short: string) =>
    ScoreVec3.from((axis) => work.score(ScoreTarget(`#${short}_${axis}`))).scaled(
      Unit.MM,
    );

  const legs = opts.legs.map((_, leg) => ({
    foot: selfVec(`l${leg}f`),
    from: selfVec(`l${leg}s`),
    to: selfVec(`l${leg}t`),
    /** Polls left in the current step; 0 when planted. */
    clock: onSelf(`l${leg}c`, 1),
  }));

  return {
    dp,
    opts,
    objectives,
    legs,
    body: vector("body"),
    /** The body's position last poll, on the body. */
    lastBody: selfVec("lb"),
    /** How far the body moved since last poll. */
    velocity: vector("v"),
    /** The yaw the legs and rig face, turned toward the body's at `turnRate`, on the body. */
    facing: onSelf("fy", Unit.MM),
    /** The body's yaw last poll, on the body. */
    lastYaw: onSelf("ly", Unit.MM),
    /** 1 on a body whose legs changed this poll, so only those bones are posed. */
    moved: onSelf("mv", 1),
    yaw: scalar("yaw"),
    sin: scalar("sin", Unit.TEN_THOUSANDTHS),
    cos: scalar("cos", Unit.TEN_THOUSANDTHS),
    /** The foot being solved, from the rig's seat on world axes, since bones keep yaw 0. */
    local: vector("local"),
    /** A world point: a rest point being probed. */
    world: vector("world"),
    direction: vector("d"),
    scratch: scalar("w"),
    /** Joints from hip (0) to foot, in the same frame as {@link local}. */
    joints: Array.from({ length: opts.bones.length + 1 }, (_, joint) =>
      vector(`j${joint}`),
    ),
    /** Legs of each group stepping this poll. */
    stepping: [scalar("g0", 1), scalar("g1", 1)],
    /** Polls each group waits after landing, on the body, so the other group gets the next step. */
    held: [onSelf("h0", 1), onSelf("h1", 1)],
    /** Solved bone frames, by `b<leg>_<bone>`. */
    frames: dp.storage(`${name}/frames`),
    /** Where the locator's NBT is copied, once per poll. */
    snapshot: dp.storage(`${name}/body`),
    /** On a body whose feet have been placed once. */
    planted: `${name}.planted`,
    /** On a body that has its bones. */
    boned: `${name}.boned`,
    /** A bone's key in {@link frames}, by leg and index. */
    boneKey: (leg: number, bone: number) => `b${leg}_${bone}`,
    boneTag: (leg: number, bone: number) => `${name}.b${leg}_${bone}`,
    locator: locator(dp),
  };
}
