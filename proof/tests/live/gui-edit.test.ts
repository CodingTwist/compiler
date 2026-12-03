// A spool edit barrel loads the item put in it, keeps it in step with its sockets, and never doubles what it holds.
import { beforeAll, beforeEach, expect, it } from "vitest";
import { useServer, type Mc } from "../../src/live";
import { dp } from "../pack";

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);
beforeEach(() => mc.reset());

const at: [number, number, number] = [4, 3, 5];
const marker = async () => (await mc.entity({ tag: "gui.editor" })).uuid;
/** Runs `cmd` at the barrel and returns its result. */
const here = async (cmd: string) =>
  (await mc.cmd(`execute at ${await marker()} run ${cmd}`)).result;
const holds = (slot: number, item: string) =>
  here(`execute if items block ~ ~ ~ container.${slot} ${item}`);
const stored = () =>
  here(
    'data get block ~ ~ ~ Items[{Slot:10b}].components."minecraft:custom_data".cores',
  );

async function open() {
  await mc.fn("proof:gui/edit_place", at);
  await mc.tick();
  await mc.fn("proof:gui/edit_put", at);
  // The stick loads on the first tick, which clears the sockets; the lock goes back on the next.
  await mc.tick(2);
}

it("loads the stick's nuggets, locks what it doesn't open, and saves each change", async () => {
  await open();
  expect(await holds(3, "minecraft:iron_nugget")).toBe(1);
  expect(await holds(4, "minecraft:barrier")).toBe(1);
  // The consumable component parsed on the real server.
  expect(
    await here(
      'data get block ~ ~ ~ Items[{Slot:10b}].components."minecraft:consumable".consume_seconds',
    ),
  ).toBe(1_000_000);

  await here("item replace block ~ ~ ~ container.3 with minecraft:air");
  await mc.tick();
  expect(await stored()).toBe(0);
  await here("item replace block ~ ~ ~ container.3 with minecraft:iron_nugget");
  await mc.tick();
  expect(await stored()).toBe(1);

  // Taken out: its nugget leaves with it, and every socket locks.
  await here("item replace block ~ ~ ~ container.10 with minecraft:air");
  await mc.tick(2);
  expect(await holds(3, "minecraft:barrier")).toBe(1);
});

it("gives the stick back as the barrel closes, holding what was fitted", async () => {
  await open();
  await mc.cmd(
    `execute as ${await marker()} at @s run function proof:zzzprivate/editor/close`,
  );
  await mc.tick();
  const drops = await mc.entities({ type: "minecraft:item" });
  expect(drops).toHaveLength(1);
  const cores = await mc.cmd(
    `data get entity ${drops[0].uuid} Item.components."minecraft:custom_data".cores`,
  );
  expect(cores.result).toBe(1);
  await mc.cmd(`kill ${drops[0].uuid}`);
});

it("empties the dropped stick when the barrel breaks while open, so its nugget isn't doubled", async () => {
  await open();
  await mc.fn("proof:gui/break", at);
  await mc.tick(2);
  const drops = await mc.entities({ type: "minecraft:item" });
  const sticks = [];
  for (const drop of drops) {
    if (
      (
        await mc.cmd(
          `execute if items entity ${drop.uuid} contents minecraft:stick`,
        )
      ).result
    )
      sticks.push(drop);
  }
  expect(sticks).toHaveLength(1);
  expect(
    (
      await mc.cmd(
        `data get entity ${sticks[0].uuid} Item.components."minecraft:custom_data".cores`,
      )
    ).result,
  ).toBe(0);
  const nuggets = drops.length - 1;
  expect(nuggets).toBeGreaterThanOrEqual(1);
  for (const drop of drops) await mc.cmd(`kill ${drop.uuid}`);
});
