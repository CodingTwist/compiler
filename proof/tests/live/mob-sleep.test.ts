// A spool mob with no player near sleeps, and stays awake only to finish a gesture it started.
import { beforeAll, beforeEach, expect, it } from "vitest";
import { useServer, type Mc } from "../../src/live";
import { dp, golem } from "../pack";

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);

const nod = () =>
  mc.cmd(
    `execute as @e[tag=golem] at @s run function proof:${golem.gestures.nod.getName()}`,
  );
const wake = () => mc.fn("proof:wake");
const cooldown = async () =>
  mc.score((await mc.entity({ tag: "golem" })).uuid, "golem.nod");

beforeEach(async () => {
  await mc.reset();
  await mc.cmd("fill ~ ~1 ~ ~8 ~1 ~8 stone");
  await mc.fn(`proof:${golem.summon.getName()}`, [4, 2, 4]);
});

it("sleeps with no player near", async () => {
  await wake();
  expect((await mc.entity({ tag: "golem" })).tags).not.toContain("golem.awake");
  expect(await mc.score("#awake", "golem.awake")).toBe(0);
});

it("stays awake to finish a gesture, then sleeps", async () => {
  await nod();
  await wake();
  expect((await mc.entity({ tag: "golem" })).tags).toEqual(
    expect.arrayContaining(["golem.awake", "golem.finishing"]),
  );

  // Awake, so its clock runs down.
  const start = (await cooldown())!;
  await mc.tick(5);
  expect(await cooldown()).toBeLessThan(start);

  await mc.tick(20);
  await wake();
  expect((await mc.entity({ tag: "golem" })).tags).not.toContain("golem.awake");
  expect(await mc.score("#awake", "golem.awake")).toBe(0);
});

it("freezes a sleeping mob's clocks", async () => {
  await wake();
  await mc.cmd("scoreboard players set @e[tag=golem] golem.nod 10");
  await mc.tick(10);
  expect(await cooldown()).toBe(10);
});
