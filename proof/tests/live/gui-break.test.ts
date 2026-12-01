// A broken spool GUI barrel drops as its placer again, and its filler doesn't spill.
import { beforeAll, beforeEach, expect, it } from "vitest";
import { useServer, type Mc } from "../../src/live";
import { dp } from "../pack";

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);
beforeEach(() => mc.reset());

it("turns the dropped barrel back into the placer and clears the filler", async () => {
  const at: [number, number, number] = [4, 3, 5];
  const skins = () => mc.entities({ tag: "gui.bench.skin" });
  await mc.fn("proof:gui/place", at);
  await mc.fn("proof:zzzprivate/bench/anchor", at);
  expect(await skins()).toHaveLength(1);

  await mc.fn("proof:gui/break", at);
  await mc.tick(2);
  const drops = await mc.entities({ type: "minecraft:item" });
  expect(drops).toHaveLength(1);
  const placer = await mc.cmd(
    `execute if items entity ${drops[0].uuid} contents minecraft:barrel[custom_data={gui:"bench"}]`,
  );
  expect(placer.result).toBe(1);
  expect(await skins()).toHaveLength(0);
  await mc.cmd(`kill ${drops[0].uuid}`);
});

it("fills an empty placed bench found off to the side of the player", async () => {
  const at: [number, number, number] = [4, 3, 5];
  await mc.fn("proof:gui/place_empty", at);
  // The place event's scan, run from a player's eyes 2 blocks over and 1 up.
  await mc.fn("proof:zzzplugin/gui/scan", [6, 4, 3]);
  const skins = await mc.entities({ tag: "gui.bench.skin" });
  expect(skins).toHaveLength(1);
  // The display sits one block above the barrel.
  const held = await mc.cmd(
    `execute at ${skins[0].uuid} run data get block ~ ~-1 ~ Items`,
  );
  expect(held.result).toBe(24);
});
