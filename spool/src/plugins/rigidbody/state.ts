// Objectives, per-body vectors, scratch slots and the function table the engine shares.
import {
  EntityType,
  Objective,
  ScoreTarget,
  ScoreVec3,
  Selector,
  Unit,
} from "@helix-mc/helix";
import type { Datapack, Score } from "@helix-mc/helix";
import { locator } from "../locator";

/** Squared speeds, for the sleep check. */
const MM2 = Unit.MM * Unit.MM;
/** One fixed contact slot per cube vertex, so no contact list is kept. */
export const VERTICES = 8;
/**
 * Contact slots: 0-7 world, 8-15 this body's vertices in another body, 16-23 the other body's
 * vertices in this one.
 */
export const SLOTS = VERTICES * 3;
/** Whether slot `i` is a contact with another body. */
export const isPaired = (i: number) => i >= VERTICES;

/** Everything the engine's builders share - whatever {@link createState} returns. */
export type RigidState = ReturnType<typeof createState>;

/** Creates the objectives, selectors, scratch slots and functions, up front so bodies can call each other. */
export function createState(dp: Datapack) {
  const self = () => Selector.self();
  const bodies = () =>
    Selector.allEntities().type(EntityType.ITEM_DISPLAY).tag("rb.body");

  const obj = (name: string) => new Objective(`rb.${name}`);
  const onSelf = (name: string, scale = 1) =>
    obj(name).score(self()).scaled(scale);
  const selfVec = (name: string, scale: number) =>
    ScoreVec3.from((axis) => obj(`${name}${axis}`).score(self())).scaled(scale);

  const body = {
    pos: selfVec("p", Unit.MM),
    vel: selfVec("v", Unit.MM),
    /**
     * Angular velocity, rad/tick. Milliradians truncate a nearly balanced cube's small tipping
     * torque to zero, so it freezes on an edge.
     */
    spin: selfVec("w", Unit.HUNDRED_THOUSANDTHS),
    /** The quaternion's real part. Thousandths wobble visibly as it drifts. */
    qw: onSelf("qw", Unit.TEN_THOUSANDTHS),
    /** The quaternion's vector part (i, j, k). */
    qv: selfVec("q", Unit.TEN_THOUSANDTHS),
    /** Half the edge length. */
    half: onSelf("half", Unit.MM),
    invMass: onSelf("im", Unit.MM),
    /** Inverse rotational inertia (a cube's inertia is the same about every axis). */
    invInertia: onSelf("ii", Unit.MM),
    sleeping: onSelf("sleep"),
    /** Decaying sum of recent |v|^2 + |omega|^2, for the sleep check. */
    motion: onSelf("motion", MM2),
    /** Upward-facing contacts last tick; a body resting on 3+ counts as ground for the one above. */
    support: onSelf("support"),
    /** How far along the last ray this body was hit; see `raycast`. */
    ray: onSelf("ray", Unit.MM),
  };

  const work = new Objective("rb.work");
  /** A scratch number, in blocks unless `scale` says otherwise; counts and flags pass 1. */
  const scalar = (name: string, scale: number = Unit.MM): Score =>
    work.score(ScoreTarget(`#${name}`)).scaled(scale);
  const count = (name: string): Score => scalar(name, 1);
  const vector = (name: string, scale: number = Unit.MM) =>
    ScoreVec3.from((axis) =>
      work.score(ScoreTarget(`#${name}_${axis}`)),
    ).scaled(scale);

  /**
   * Contact slot `i`: hit flag, world point and lever arm, unit normal, depth, inverse effective
   * mass along the normal, bounce target, and the impulses accumulated so far.
   */
  const contact = (i: number) => ({
    hit: count(`c${i}.hit`),
    point: vector(`c${i}.p`),
    r: vector(`c${i}.r`),
    normal: vector(`c${i}.n`),
    depth: scalar(`c${i}.d`),
    kn: scalar(`c${i}.kn`),
    target: scalar(`c${i}.target`),
    acc: scalar(`c${i}.acc`),
    friction: vector(`c${i}.f`),
    /** Lever arm on the other body. */
    ro: vector(`c${i}.ro`),
    /** The other body's inverse mass and inertia for this contact; 0 when it acts as ground. */
    oim: scalar(`c${i}.oim`),
    oii: scalar(`c${i}.oii`),
  });

  /**
   * The other body of the pair being checked, copied into scratch so the solver can run as
   * this body. Written back when a contact moved it.
   */
  const other = {
    pos: vector("o.p"),
    vel: vector("o.v"),
    spin: vector("o.w", Unit.HUNDRED_THOUSANDTHS),
    half: scalar("o.half"),
    invMass: scalar("o.im"),
    invInertia: scalar("o.ii"),
    sleeping: count("o.sleep"),
    support: count("o.support"),
    axes: [0, 1, 2].map((axis) => vector(`o.h${axis}`)),
    /** Set when a hard hit should wake the other body. */
    wake: count("o.wake"),
  };

  const objectives = [
    work,
    ...[body.pos, body.vel, body.spin, body.qv].flatMap((vector) =>
      vector.components.map((score) => score.objective),
    ),
    ...[
      body.qw,
      body.half,
      body.invMass,
      body.invInertia,
      body.sleeping,
      body.motion,
      body.support,
      body.ray,
    ].map((score) => score.objective),
  ];

  const fn = {
    init: dp.createFunction("init", "load"),
    tick: dp.createFunction("tick", "tick"),
    step: dp.createFunction("step"),
    impulse: dp.createFunction("impulse"),
    wake: dp.createFunction("wake"),
    thaw: dp.createFunction("thaw"),
    solvePass: dp.createFunction("solve/pass"),
    pair: dp.createFunction("pair/check"),
    pairSolve: dp.createFunction("pair/solve"),
    pairPass: dp.createFunction("pair/pass"),
    ray: dp.createFunction("ray"),
    /** One per separating axis: the other body's 3 face axes, then this body's. */
    pairAxes: Array.from({ length: 6 }, (_, axis) =>
      dp.createFunction(`pair/axis_${axis}`),
    ),
    /** Builds world contacts; only world slots use it. */
    detect: Array.from({ length: VERTICES }, (_, i) =>
      dp.createFunction(`contact/detect_${i}`),
    ),
    solve: Array.from({ length: SLOTS }, (_, i) =>
      dp.createFunction(`contact/solve_${i}`),
    ),
  };

  return {
    dp,
    self,
    bodies,
    body,
    work,
    scalar,
    count,
    vector,
    contact,
    other,
    objectives,
    fn,
    /** Render buffer, so each body costs two entity writes instead of seven. */
    render: dp.storage("rb/render"),
    locator: locator(dp),
  };
}
