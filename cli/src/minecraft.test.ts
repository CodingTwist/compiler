import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { minecraftTarget, parseLog, resolveOut } from "./minecraft.js";
import type { HelixConfig } from "@helix-mc/helix";

function instance(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helix-mc-"));
  for (const world of ["Test", "Other"]) {
    fs.mkdirSync(path.join(dir, "saves", world), { recursive: true });
    fs.writeFileSync(path.join(dir, "saves", world, "level.dat"), "");
  }
  return dir;
}

const config = (overrides: Partial<HelixConfig>): HelixConfig => ({
  name: "demo",
  entry: "x.ts",
  ...overrides,
});

describe("output paths", () => {
  it("--out beats minecraft.dir, which beats out, and --world beats minecraft.world", () => {
    const dir = instance();
    const made = config({
      minecraft: { dir, world: "Test" },
      out: { datapack: "build" },
    });
    const mc = minecraftTarget(made, "/root");
    expect(resolveOut(made, "/root", mc).datapack).toBe(
      path.join(dir, "saves/Test/datapacks/demo"),
    );
    expect(resolveOut(made, "/root", mc).resourcePack).toBe(
      path.join(dir, "resourcepacks/demo"),
    );
    expect(resolveOut(made, "/root", mc, "/ci/pack.zip").datapack).toBe(
      "/ci/pack.zip",
    );
    expect(minecraftTarget(made, "/root", "Other")?.world).toBe(
      path.join(dir, "saves/Other"),
    );

    const ci = config({
      minecraft: { dir: undefined, world: "Test" },
      out: { datapack: "build" },
    });
    expect(resolveOut(ci, "/root", minecraftTarget(ci, "/root")).datapack).toBe(
      "/root/build",
    );
    expect(resolveOut(config({}), "/root", undefined).datapack).toBe(
      "/root/out/demo",
    );
  });

  it("fails loudly on a missing dir or world", () => {
    expect(() =>
      minecraftTarget(config({ minecraft: { dir: "/nope" } }), "/"),
    ).toThrow(/no saves/);
    const dir = instance();
    expect(() =>
      minecraftTarget(config({ minecraft: { dir, world: "Gone" } }), "/"),
    ).toThrow(/no world "Gone" - worlds: (Test, Other|Other, Test)/);
  });
});

// Trimmed from a real 26.3 latest.log: two data loads, each with its own errors.
const LOG = `[22:33:33] [Worker-ResourceReload-31/INFO]: Loaded 1878 advancements
[22:33:35] [Server thread/ERROR]: Failed to load function demo:old/thing
java.util.concurrent.CompletionException: java.lang.IllegalArgumentException: Whilst parsing command on line 2: old problem
	at knot//net.minecraft.server.ServerFunctionLibrary.readLines(ServerFunctionLibrary.java:119)
[03:11:58] [Worker-ResourceReload-70/ERROR]: Registry loading errors:
> Errors in registry minecraft:item_modifier:
>> Errors in element demo:load_arrow:
java.lang.IllegalStateException: Failed to parse demo:load_arrow from pack file/demo
	at knot//net.minecraft.resources.RegistryLoadTask$PendingRegistration.loadFromResource(RegistryLoadTask.java:111)
[03:15:10] [Worker-ResourceReload-71/INFO]: Loaded 1879 advancements
[03:15:11] [Render thread/ERROR]: Failed to load function demo:zzzprivate/spear/tick_one
java.util.concurrent.CompletionException: java.lang.IllegalArgumentException: Whilst parsing command on line 6: Expected whitespace to end one argument, but found trailing data at position 179: ...5__object_<--[HERE]
	at java.base/java.util.concurrent.CompletableFuture.wrapInCompletionException(CompletableFuture.java:323)
[03:15:12] [Render thread/INFO]: Loaded 65 advancements`;

describe("parseLog", () => {
  it("keeps only the last load's errors, each assigned to its own load", () => {
    expect(parseLog(LOG)).toEqual([
      {
        time: "03:11:58",
        message:
          "Registry loading errors:\n> Errors in registry minecraft:item_modifier:\n>> Errors in element demo:load_arrow:\nFailed to parse demo:load_arrow from pack file/demo",
      },
      {
        time: "03:15:11",
        fn: "demo:zzzprivate/spear/tick_one",
        line: 6,
        message:
          "Expected whitespace to end one argument, but found trailing data at position 179: ...5__object_<--[HERE]",
      },
    ]);
    expect(parseLog(LOG, { all: true })[0]).toMatchObject({
      fn: "demo:old/thing",
      line: 2,
    });
  });

  it("a clean reload hides older errors", () => {
    expect(
      parseLog(
        `${LOG}\n[04:00:00] [Worker-ResourceReload-80/INFO]: Loaded 1879 advancements`,
      ),
    ).toEqual([]);
  });
});
