// A custom item on an inert base: vanilla won't smelt it, and it's matched by its id alone.
import { beforeAll, expect, it } from "vitest";
import { useServer, type Mc } from "../../src/live";
import { dp, objective } from "../pack";

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);

/** Runs `fn` to fill a furnace, lets it burn, then reads what's in it. */
async function burn(fn: string) {
  await mc.fn(`proof:${fn}`, [2, 2, 2]);
  await mc.tick(220);
  await mc.fn("proof:scrap/check", [2, 2, 2]);
  return {
    scrap: await mc.score("#scrap", objective),
    smelted: await mc.score("#smelted", objective),
  };
}

it("smelts ancient debris, so the furnace works", async () => {
  expect(await burn("scrap/smelt_debris")).toEqual({ scrap: 0, smelted: 1 });
});

it("leaves scrap unsmelted, and matches it renamed", async () => {
  expect(await burn("scrap/smelt")).toEqual({ scrap: 1, smelted: 0 });
});
