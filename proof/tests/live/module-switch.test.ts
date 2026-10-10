// A twine module switched off and back on in game with its generated disable/enable.
import { beforeAll, expect, it } from "vitest";
import { useServer, type Mc } from "../../src/live";
import { dp, objective } from "../pack";

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);

const ticked = async () => (await mc.score("#ticked", objective)) ?? 0;

it("stops a disabled module's tick and resumes it when enabled", async () => {
  const start = await ticked();
  await mc.tick(5);
  expect(await ticked()).toBe(start + 5);

  await mc.fn("proof:counter/disable");
  const off = await ticked();
  await mc.tick(5);
  expect(await ticked()).toBe(off);

  await mc.fn("proof:counter/enable");
  await mc.tick(3);
  expect(await ticked()).toBe(off + 3);
});
