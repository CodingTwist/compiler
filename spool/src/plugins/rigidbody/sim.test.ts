// Drops bodies in the helix simulator and checks they land, slide, bounce and stack sensibly.
import { describe, expect, it } from "vitest";
import { Datapack, Item, Sim, buildDatapack, quat, v26_3 } from "@helix-mc/helix";
import type { Quat } from "@helix-mc/helix";
import { installKit } from "../../kit";
import { rigidbody } from ".";

installKit([rigidbody]);

type V3 = [number, number, number];
interface BodyInit {
  at: V3;
  rotation?: Quat;
  spin?: V3;
  vel?: V3;
}

/** Top of the floor: every block below y=64 is solid. */
const FLOOR = 64;
/** A wall: every block at x >= 3 is solid. */
const WALL = 3;

/** Builds the pack, spawns each body with its own spawn function, and gives it a starting push. */
function world(...bodies: BodyInit[]) {
  const dp = new Datapack("test", v26_3);
  const rb = dp.rigidbody();
  bodies.forEach((body, index) =>
    dp
      .public(`spawn_${index}`)
      .build((asCaller) =>
        rb.spawn(asCaller, { item: Item.STONE, rotation: body.rotation }),
      ),
  );
  dp.public("freeze").build((asCaller) =>
    asCaller
      .execute()
      .as(rb.bodies())
      .run((asBody) => rb.freeze(asBody)),
  );
  dp.public("thaw").build((asCaller) =>
    asCaller
      .execute()
      .as(rb.bodies())
      .run((asBody) => rb.thaw(asBody)),
  );
  const sim = new Sim(buildDatapack(dp), {
    block: (x, y) =>
      y < FLOOR || x >= WALL ? "minecraft:stone" : "minecraft:air",
    blockTags: { "minecraft:air": ["minecraft:air"] },
  });
  sim.load();
  const ids = bodies.map((body, index) => {
    sim.run(
      `execute positioned ${body.at.join(" ")} run function test:spawn_${index}`,
    );
    const spawned = sim.entities.at(-1)!;
    "xyz".split("").forEach((axis, i) => {
      sim.setScore(spawned.uuid, `rb.v${axis}`, body.vel?.[i] ?? 0);
      sim.setScore(spawned.uuid, `rb.w${axis}`, body.spin?.[i] ?? 0);
    });
    return spawned.uuid;
  });
  const get = (id: string, objective: string) => sim.score(id, objective) ?? 0;
  const pos = (id: string) =>
    ["px", "py", "pz"].map((axis) => get(id, `rb.${axis}`) / 1000) as V3;
  const asleep = () => ids.every((id) => get(id, "rb.sleep") === 1);
  const trace: V3[][] = [];
  const run = (ticks: number) => {
    for (let i = 0; i < ticks && !asleep(); i++) {
      sim.tick();
      trace.push(ids.map(pos));
    }
  };
  const orientation = (index: number) =>
    ["qw", "qx", "qy", "qz"].map((objective) => get(ids[index], `rb.${objective}`) / 10000);
  return { sim, run, asleep, trace, orientation, pos: (index: number) => pos(ids[index]) };
}

/** How far the cube is from resting on a face: 0 when some local axis points straight up. */
function tiltFromFlat([qw, qx, qy, qz]: number[]): number {
  const up = [
    2 * (qx * qy + qz * qw),
    1 - 2 * (qx * qx + qz * qz),
    2 * (qy * qz - qx * qw),
  ];
  return 1 - Math.max(...up.map(Math.abs));
}

const REST = FLOOR + 0.5;

describe("rigidbody freeze (emitted commands, interpreted)", () => {
  it("holds a falling body in the air until thawed, then lets it land", () => {
    const scene = world({ at: [0.5, 68.5, 0.5] });
    scene.run(3);
    scene.sim.run("function test:freeze");
    const held = scene.pos(0);
    scene.run(20);
    expect(scene.pos(0)).toEqual(held);
    scene.sim.run("function test:thaw");
    scene.run(400);
    expect(scene.sim.errors).toEqual([]);
    expect(scene.asleep()).toBe(true);
    expect(Math.abs(scene.pos(0)[1] - REST)).toBeLessThanOrEqual(0.025);
  });
});

describe("rigidbody on a flat floor (emitted commands, interpreted)", () => {
  it("lands a level cube on the floor and sleeps", () => {
    const scene = world({ at: [0.5, 66.5, 0.5] });
    scene.run(400);
    expect(scene.sim.errors).toEqual([]);
    expect(scene.asleep()).toBe(true);
    expect(Math.abs(scene.pos(0)[1] - REST)).toBeLessThanOrEqual(0.025);
  });

  it("tumbles a tilted, spinning cube flat without sinking or exploding", () => {
    const scene = world({
      at: [0.5, 67, 0.5],
      rotation: mul(quat("x", 35), quat("z", 20)),
      spin: [4000, 0, 2500],
    });
    scene.run(600);
    expect(scene.sim.errors).toEqual([]);
    expect(Math.min(...scene.trace.map((frame) => frame[0][1]))).toBeGreaterThan(
      FLOOR + 0.4,
    );
    expect(Math.hypot(...scene.orientation(0))).toBeCloseTo(1, 2);
    expect(scene.asleep()).toBe(true);
    expect(tiltFromFlat(scene.orientation(0))).toBeLessThan(0.02);
    expect(Math.abs(scene.pos(0)[1] - REST)).toBeLessThanOrEqual(0.04);
  });

  it("slides to a stop on friction", () => {
    const scene = world({ at: [0.5, REST, 0.5], vel: [0, 0, 150] });
    scene.run(400);
    expect(scene.sim.errors).toEqual([]);
    expect(scene.asleep()).toBe(true);
    expect(tiltFromFlat(scene.orientation(0))).toBeLessThan(0.02);
    expect(Math.abs(scene.pos(0)[2] - 0.5)).toBeLessThan(3);
  });

  it("bounces off a wall instead of passing through it", () => {
    const scene = world({ at: [0.5, REST, 0.5], vel: [800, 0, 0] });
    scene.run(400);
    const xs = scene.trace.map((frame) => frame[0][0]);
    expect(scene.sim.errors).toEqual([]);
    // It reaches the wall, and its +x face never goes more than the slop past x = 3.
    expect(Math.max(...xs)).toBeGreaterThan(WALL - 0.7);
    expect(Math.max(...xs)).toBeLessThanOrEqual(WALL - 0.5 + 0.12);
    expect(scene.asleep()).toBe(true);
  });
});

describe("rigidbody against other bodies (emitted commands, interpreted)", () => {
  it("stacks a cube on another and both sleep", () => {
    const scene = world({ at: [0.5, REST, 0.5] }, { at: [0.5, REST + 1.5, 0.5] });
    scene.run(400);
    expect(scene.sim.errors).toEqual([]);
    expect(scene.asleep()).toBe(true);
    expect(Math.abs(scene.pos(0)[1] - REST)).toBeLessThanOrEqual(0.04);
    expect(Math.abs(scene.pos(1)[1] - (REST + 1))).toBeLessThanOrEqual(0.04);
    expect(tiltFromFlat(scene.orientation(1))).toBeLessThan(0.01);
  });

  it("drops a tilted cube onto another's corner without passing through", () => {
    const scene = world(
      { at: [0.5, REST, 0.5] },
      { at: [1.1, REST + 2, 0.8], rotation: mul(quat("x", 35), quat("z", 20)) },
    );
    scene.run(600);
    expect(scene.sim.errors).toEqual([]);
    expect(scene.asleep()).toBe(true);
    // Settled cubes are nearly axis-aligned, so they overlap unless apart on some axis.
    const gap = Math.max(...scene.pos(0).map((coord, i) => Math.abs(coord - scene.pos(1)[i])));
    expect(gap).toBeGreaterThan(0.9);
    expect(tiltFromFlat(scene.orientation(1))).toBeLessThan(0.02);
    expect(Math.min(...scene.trace.map((frame) => frame[1][1]))).toBeGreaterThan(
      FLOOR + 0.4,
    );
  });

  it("pushes a resting cube when another slides into it", () => {
    const scene = world(
      { at: [0.5, REST, 0.5], vel: [300, 0, 0] },
      { at: [1.8, REST, 0.5] },
    );
    scene.run(400);
    expect(scene.sim.errors).toEqual([]);
    expect(scene.pos(1)[0]).toBeGreaterThan(1.9);
    expect(scene.pos(1)[0] - scene.pos(0)[0]).toBeGreaterThan(0.9);
  });
});

function mul(left: number[], right: number[]): Quat {
  const [ax, ay, az, aw] = left;
  const [bx, by, bz, bw] = right;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
