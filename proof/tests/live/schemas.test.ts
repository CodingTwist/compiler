// Every generated loot function and condition, with every field set, parses on the real server.
//
// 26.3 refuses to start on an item modifier or predicate it can't parse, so the server booting
// is most of the check; the lookups confirm each one was registered.
import { beforeAll, expect, it } from "vitest";
import { useServer, type Mc } from "../../src/live";
import { components, dp, lootSchemas } from "../pack";

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);

it("loads an item modifier for every loot function", async () => {
  const missing: string[] = [];
  for (const name of lootSchemas.modifiers)
    if (!(await mc.loaded("item_modifier", name))) missing.push(name);
  expect(lootSchemas.modifiers.length).toBeGreaterThan(40);
  expect(missing).toEqual([]);
});

it("loads a predicate for every loot condition", async () => {
  const missing: string[] = [];
  for (const name of lootSchemas.predicates)
    if (!(await mc.loaded("predicate", name))) missing.push(name);
  expect(lootSchemas.predicates.length).toBeGreaterThan(15);
  expect(missing).toEqual([]);
});

it("could sample every one", () => {
  expect(lootSchemas.skipped).toEqual([]);
});

it("loads every component, as JSON and as SNBT", async () => {
  const missing: string[] = [];
  for (const name of components.modifiers)
    if (!(await mc.loaded("item_modifier", name))) missing.push(`json ${name}`);
  for (const name of components.functions)
    if (!(await mc.loaded("function", name))) missing.push(`snbt ${name}`);
  expect(components.modifiers.length).toBeGreaterThan(100);
  expect(missing).toEqual([]);
  expect(components.skipped).toEqual([]);
});
