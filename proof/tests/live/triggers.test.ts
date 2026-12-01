// Every generated trigger, with every condition set, parses on the real server.
import { beforeAll, expect, it } from "vitest";
import { useServer, type Mc } from "../../src/live";
import { dp, triggerAdvancements } from "../pack";

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);

it("loads an advancement for every trigger", async () => {
  const missing: string[] = [];
  for (const name of triggerAdvancements)
    if (!(await mc.advancement(name))) missing.push(name);
  expect(triggerAdvancements.length).toBeGreaterThan(50);
  expect(missing).toEqual([]);
});
