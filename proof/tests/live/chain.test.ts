// helix's Sim stops a command chain where the game does, and `/compute` reads by provider id.
import { afterAll, beforeAll, expect, it } from "vitest";
import { buildDatapack, Sim } from "@helix-mc/helix";
import { useServer, type Mc } from "../../src/live";
import { dp, objective } from "../pack";

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);
afterAll(
  async () =>
    void (await mc?.cmd("gamerule max_command_sequence_length 65536")),
);

it("reads a score through a registered provider id, as inline", async () => {
  expect(
    buildDatapack(dp).get("data/proof/function/compute_interned.mcfunction"),
  ).toMatch(/"proof:zzz\/\w+"/);
  await mc.cmd(`scoreboard players set #r ${objective} 6`);
  await mc.cmd(`scoreboard players set #q ${objective} 4`);
  await mc.cmd("function proof:compute_interned");
  expect(await mc.score("#out", objective)).toBe(22);

  await mc.cmd("reload");
  await mc.cmd(`scoreboard players set #out ${objective} 0`);
  await mc.cmd("function proof:compute_interned");
  expect(await mc.score("#out", objective)).toBe(22);
});

/** How far `#n` got in game and in Sim when `fn` runs under a limit of `limit` commands. */
async function stopsAt(fn: string, limit: number) {
  await mc.cmd(`gamerule max_command_sequence_length ${limit}`);
  await mc.cmd(`scoreboard players set #n ${objective} 0`);
  await mc.cmd(`function proof:${fn}`);
  const game = await mc.score("#n", objective);

  const sim = new Sim(buildDatapack(dp), { commandLimit: limit });
  sim.setScore("#n", objective, 0);
  if (fn === "chain/forked")
    for (let step = 0; step < 3; step++)
      sim.summon("marker", [0, 0, 0], { Tags: ["proof.fork"] });
  sim.run(`function proof:${fn}`);
  return { game, sim: sim.score("#n", objective) };
}

for (const [fn, limit] of [
  ["chain/plain", 13],
  ["chain/guarded", 13],
  ["chain/nested", 13],
  ["chain/forked", 13],
] as const) {
  it(`stops ${fn} where the game does`, async () => {
    if (fn === "chain/forked")
      (await mc.cmd("summon marker ~ ~ ~ {Tags:[proof.fork]}"),
        await mc.cmd("summon marker ~ ~ ~ {Tags:[proof.fork]}"),
        await mc.cmd("summon marker ~ ~ ~ {Tags:[proof.fork]}"));
    const { game, sim } = await stopsAt(fn, limit);
    if (fn === "chain/forked")
      await mc.cmd("kill @e[type=marker,tag=proof.fork]");
    expect(game).toBeGreaterThan(0);
    expect(sim).toBe(game);
  });
}
