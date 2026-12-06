// Walks a body in the helix simulator and checks the legs stay attached, keep their length and plant on the ground.
import { describe, expect, it } from "vitest";
import { Block, Datapack, Sim, buildDatapack, v26_3 } from "@helix-mc/helix";
import { limb } from ".";
import type { Leg, LimbOptions } from ".";

/** Top of the floor: every block below y=64 is solid, plus a raised block at x=1..2, z=5. */
const FLOOR = 64;
const BONES = [1.0, 1.2];
const MOUNT_Y = 0.5;

/** Members for every vanilla tag the ground blocks name; only the blocks these tests place. */
const GROUND_TAGS = {
  "minecraft:air": ["minecraft:air"],
  "minecraft:replaceable": ["minecraft:air", "minecraft:short_grass"],
  "minecraft:slabs": ["minecraft:stone_slab"],
  "minecraft:rails": ["minecraft:rail"],
  ...Object.fromEntries(
    ["all_signs", "banners", "buttons", "small_flowers", "saplings", "crops", "corals", "wool_carpets", "pressure_plates", "trapdoors", "beds"].map(
      (name) => [`minecraft:${name}`, []],
    ),
  ),
};

/** Walks `legs` on the floor; `extra` places a block over it, or returns undefined. */
function world(
  legs: Leg[],
  yaw = 0,
  extra: (x: number, y: number, z: number) => string | undefined = () => undefined,
  tuning: Partial<LimbOptions> = {},
) {
  const dp = new Datapack("test", v26_3);
  limb(dp.group("spider"), {
    name: "spider",
    legs,
    bones: BONES,
    block: Block.BLACK_CONCRETE,
    mountY: MOUNT_Y,
    ...tuning,
  });
  const sim = new Sim(buildDatapack(dp), {
    block: (x, y, z) =>
      extra(x, y, z) ??
      (y < FLOOR || (y === FLOOR && x === 1 && z === 5)
        ? "minecraft:stone"
        : "minecraft:air"),
    blockTags: GROUND_TAGS,
  });
  sim.load();
  sim.run(`summon marker 0.5 ${FLOOR} 0.5 {Rotation:[${yaw}f,0f]}`);
  const body = sim.entities.at(-1)!.uuid;
  const poll = () =>
    sim.run(
      `execute as ${body} at @s run function test:zzzprivate/spider/update`,
    );
  const moveTo = (x: number, z: number) =>
    sim.run(`tp ${body} ${x} ${FLOOR} ${z}`);
  const score = (objective: string, who = body) => sim.score(who, objective) ?? 0;
  const foot = (i: number) =>
    ["x", "y", "z"].map((axis) => score(`spider.l${i}f${axis}`) / 1000);
  const joint = (index: number) =>
    ["x", "y", "z"].map((axis) => score("spider.work", `#j${index}_${axis}`) / 1000);
  return {
    sim,
    poll,
    moveTo,
    turnTo: (yaw: number) => sim.run(`data merge entity ${body} {Rotation:[${yaw}f,0f]}`),
    foot,
    joint,
    clock: (i: number) => score(`spider.l${i}c`),
    score,
    /** 1 if the legs changed this poll. */
    moved: () => score("spider.mv"),
    /** How far a foot moved across the ground. */
    stepped: (from: number[], to: number[]) => Math.hypot(to[0] - from[0], to[2] - from[2]),
  };
}

const dist = (axis: number[], to: number[]) =>
  Math.hypot(...axis.map((coord, i) => coord - to[i]));

describe("limb (emitted commands, interpreted)", () => {
  it("plants the foot at rest and reaches it from the hip with bone lengths kept", () => {
    const spider = world([{ hip: [0.3, 0.4, 0], rest: [1.4, 0, 0.6], group: 0 }]);
    spider.poll();
    expect(spider.sim.errors).toEqual([]);
    // Yaw 0: left is +x, forward is +z.
    expect(spider.foot(0)).toEqual([1.9, FLOOR, 1.1]);
    expect(dist(spider.joint(0), [0.3, 0.4 - MOUNT_Y, 0])).toBeLessThan(0.001);
    const end = [1.4, -MOUNT_Y, 0.6];
    expect(dist(spider.joint(2), end)).toBeLessThan(0.05);
    BONES.forEach((len, bone) =>
      expect(Math.abs(dist(spider.joint(bone), spider.joint(bone + 1)) - len)).toBeLessThan(
        0.02,
      ),
    );
    // Knee up, above the straight line from hip to foot.
    expect(spider.joint(1)[1]).toBeGreaterThan(0);
    // Each frame starts at its joint and turns +z along its bone.
    const frames = spider.sim.storage("test:spider/frames") as Record<
      string,
      { transformation: { translation: number[]; left_rotation: number[] } }
    >;
    BONES.forEach((len, bone) => {
      const {
        translation,
        left_rotation: [x, y, z, real],
      } = frames[`b0_${bone}`].transformation;
      expect(dist(translation, spider.joint(bone))).toBeLessThan(0.001);
      const zAxis = [
        2 * (x * z + y * real),
        2 * (y * z - x * real),
        1 - 2 * (x * x + y * y),
      ];
      const along = spider.joint(bone + 1).map((coord, axis) => (coord - spider.joint(bone)[axis]) / len);
      expect(dist(zAxis, along)).toBeLessThan(0.02);
    });
  });

  it("solves on world axes, so the bones need no yaw", () => {
    const spider = world(
      [{ hip: [0.3, 0.4, 0], rest: [1.4, 0, 0.6], group: 0 }],
      90,
    );
    spider.poll();
    expect(spider.sim.errors).toEqual([]);
    // Yaw 90 faces -x: left is +z.
    expect(dist(spider.joint(0), [0, 0.4 - MOUNT_Y, 0.3])).toBeLessThan(0.002);
    expect(dist(spider.joint(2), [-0.6, -MOUNT_Y, 1.4])).toBeLessThan(0.05);
  });

  /** Lands exactly on the rest point, so a teleport's step isn't led. */
  const ON_REST: Partial<LimbOptions> = { lead: 0 };
  const LEG: Leg = { hip: [0.3, 0.4, 0], rest: [0.6, 0, 1.4], group: 0 };

  it("steps a drifted foot onto the ground, over a few polls", () => {
    const spider = world([LEG], 0, undefined, ON_REST);
    spider.poll();
    spider.moveTo(0.5, 2.5);
    spider.poll();
    expect(spider.sim.errors).toEqual([]);
    expect(spider.clock(0)).toBe(2);
    spider.poll();
    spider.poll();
    expect(spider.clock(0)).toBe(0);
    expect(spider.foot(0)).toEqual([1.1, FLOOR, 3.9]);
    spider.moveTo(0.5, 4.5);
    // One poll held after landing, then three to step.
    for (let i = 0; i < 4; i++) spider.poll();
    // Onto the raised block at x=1, z=5: one block up.
    expect(spider.foot(0)).toEqual([1.1, FLOOR + 1, 5.9]);
  });

  /** Steps the test leg once, so its foot lands at x 1.1, z 3.9. */
  const stepOnto = (extra: (x: number, y: number, z: number) => string | undefined) => {
    const spider = world([LEG], 0, extra, ON_REST);
    spider.poll();
    spider.moveTo(0.5, 2.5);
    for (let i = 0; i < 3; i++) spider.poll();
    expect(spider.sim.errors).toEqual([]);
    return spider;
  };

  it("steps through grass onto the block below it", () => {
    const spider = stepOnto((x, y, z) =>
      x === 1 && y === FLOOR && z === 3 ? "minecraft:short_grass" : undefined,
    );
    expect(spider.foot(0)).toEqual([1.1, FLOOR, 3.9]);
  });

  it("steps through a rail onto the block below it", () => {
    const spider = stepOnto((x, y, z) =>
      x === 1 && y === FLOOR && z === 3 ? "minecraft:rail" : undefined,
    );
    expect(spider.foot(0)).toEqual([1.1, FLOOR, 3.9]);
  });

  it("doesn't step into a wall two blocks high", () => {
    const spider = world(
      [LEG],
      0,
      (x, y, z) => (x === 1 && y >= FLOOR && y <= FLOOR + 2 && z === 3 ? "minecraft:stone" : undefined),
      ON_REST,
    );
    spider.poll();
    const planted = spider.foot(0);
    spider.moveTo(0.5, 2.5);
    spider.poll();
    expect(spider.sim.errors).toEqual([]);
    expect(spider.clock(0)).toBe(0);
    expect(spider.foot(0)).toEqual(planted);
  });

  it("steps onto the top face of a bottom slab", () => {
    const spider = stepOnto((x, y, z) =>
      x === 1 && y === FLOOR - 1 && z === 3 ? "minecraft:stone_slab[type=bottom]" : undefined,
    );
    expect(spider.foot(0)).toEqual([1.1, FLOOR - 0.5, 3.9]);
  });

  it("lands ahead of a walking body by its motion", () => {
    const spider = world([LEG]);
    spider.poll();
    let z = 0.5;
    while (spider.clock(0) === 0) {
      z += 0.25;
      spider.moveTo(0.5, z);
      spider.poll();
    }
    // Drifted past 0.9 at body z 1.5: rest z 2.9, plus 4.5 polls at 0.25 a poll.
    expect(z).toBe(1.5);
    for (let i = 0; i < 2; i++) spider.poll();
    expect(spider.foot(0)[2]).toBeCloseTo(2.9 + 1.125, 2);
  });

  it("stops stepping once the body stops, even after a snap turn", () => {
    const spider = world([LEG, { hip: [-0.3, 0.4, 0], rest: [-0.6, 0, 1.4], group: 1 }]);
    spider.poll();
    for (let z = 0.75; z < 4; z += 0.25) {
      spider.moveTo(0.5, z);
      spider.poll();
    }
    // A mob starting a path snaps its yaw by up to 90 a tick.
    spider.turnTo(100);
    let longest = 0;
    for (let i = 0; i < 30; i++) {
      const before = [spider.foot(0), spider.foot(1)];
      spider.poll();
      longest = Math.max(longest, ...[0, 1].map((leg) => spider.stepped(before[leg], spider.foot(leg))));
    }
    // Turned 15 a poll, a foot steps round the body (about 2.8 over three polls here), not 4.5 across it.
    expect(longest).toBeLessThan(1);
    for (let i = 0; i < 10; i++) {
      spider.poll();
      expect([spider.clock(0), spider.clock(1)]).toEqual([0, 0]);
    }
  });

  it("poses the bones only while the legs move", () => {
    const spider = world([LEG], 0, undefined, ON_REST);
    // As if posed once: a body with no bones counts as moved, so they get its frames.
    spider.sim.run("tag @e[type=marker,limit=1] add spider.boned");
    spider.poll();
    spider.poll();
    // A pose with nothing new replays the bone's last move on the client.
    expect(spider.moved()).toBe(0);
    spider.moveTo(0.5, 2.5);
    spider.poll();
    expect(spider.moved()).toBe(1);
    // Still, but the step it started runs on.
    spider.poll();
    expect(spider.moved()).toBe(1);
    for (let i = 0; i < 4; i++) spider.poll();
    expect(spider.moved()).toBe(0);
    spider.turnTo(10);
    spider.poll();
    expect(spider.moved()).toBe(1);
  });

  it("turns the legs at most 15 a poll, and the long way never", () => {
    const spider = world([LEG], 170);
    spider.poll();
    spider.turnTo(-170);
    const facing = () => spider.score("spider.fy") / 1000;
    spider.poll();
    // 20 to the right across -180, not 340 to the left.
    expect(facing()).toBeCloseTo(-175, 1);
    spider.poll();
    expect(facing()).toBeCloseTo(-170, 1);
    spider.turnTo(90);
    spider.poll();
    // Left from -170 wraps past 180.
    expect(facing()).toBeCloseTo(175, 1);
  });

  it("holds a group back while the other group steps", () => {
    const spider = world([
      { hip: [0.3, 0.4, 0], rest: [1.2, 0, 0.5], group: 0 },
      { hip: [-0.3, 0.4, 0], rest: [-1.2, 0, 0.5], group: 1 },
    ]);
    spider.poll();
    spider.moveTo(0.5, 2.5);
    spider.poll();
    expect([spider.clock(0), spider.clock(1)]).toEqual([2, 0]);
    spider.poll();
    spider.poll();
    expect(spider.clock(0)).toBe(0);
    spider.poll();
    expect(spider.clock(1)).toBe(2);
    // Both drift again while group 1 lands: group 0 steps next, though it is checked first either way.
    spider.moveTo(0.5, 5.5);
    spider.poll();
    spider.poll();
    expect(spider.clock(1)).toBe(0);
    spider.poll();
    expect([spider.clock(0), spider.clock(1)]).toEqual([2, 0]);
    // Group 0 lands still drifted, and sits out a poll so group 1 isn't starved.
    spider.moveTo(0.5, 8.5);
    spider.poll();
    spider.poll();
    spider.poll();
    expect([spider.clock(0), spider.clock(1)]).toEqual([0, 2]);
  });
});
