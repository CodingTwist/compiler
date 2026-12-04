import { describe, it, expect, afterAll, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { buildDatapack, Selector, v1_21_4 } from "@helix-mc/helix";
import { loadPack, worldDir } from "./load.js";
import { runCli } from "./run.js";

// The fixture can't import helix source under vitest, so its version comes from a global.
(globalThis as Record<string, unknown>).__fixtureVersion = v1_21_4;
const roots: string[] = [];
afterAll(() =>
  roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })),
);

function fixture(
  versionIn: "config" | "entry" | "both" = "config",
  packs = "",
): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "helix-cli-"));
  roots.push(root);
  fs.writeFileSync(
    path.join(root, "helix.config.ts"),
    `export default {
  name: "Fixture", ${versionIn === "entry" ? "" : "version: (globalThis as any).__fixtureVersion,"} entry: "src/pack.ts",
  targets: ["vanilla", "paper"],
  out: { datapack: "saves/w/datapacks/fixture" },
  debug: { comments: true },
  ${packs}
};`,
  );
  fs.mkdirSync(path.join(root, "src"));
  fs.writeFileSync(
    path.join(root, "src/pack.ts"),
    `export default Object.assign((dp: any, build: any) => dp.public("hi").build((c: any) => c.say(build.mode + " " + build.target)),
  ${versionIn === "config" ? "{}" : "{ version: (globalThis as any).__fixtureVersion }"});`,
  );
  return root;
}

describe("loadPack", () => {
  it("creates one Datapack per target from the config and runs the entry into it", async () => {
    const root = fixture();
    const loaded = await loadPack({ root, mode: "dev" });
    const [vanilla, paper] = loaded.packs;
    expect(vanilla.dp.name).toBe("fixture");
    expect(vanilla.out.datapack).toBe(
      path.join(root, "saves/w/datapacks/fixture"),
    );
    expect(paper.out.datapack).toBe(
      path.join(root, "saves/w/datapacks/fixture-paper"),
    );
    expect(vanilla.dp.debug.comments).toBe(true);
    expect(
      buildDatapack(paper.dp).get("data/fixture/function/hi.mcfunction"),
    ).toContain("say dev paper");
    expect(worldDir(loaded)).toBe(path.join(root, "saves/w"));
  });

  it("prod turns debug off; --target narrows to one", async () => {
    const { packs } = await loadPack({
      root: fixture(),
      mode: "prod",
      target: "vanilla",
    });
    expect(packs.map((pack) => pack.target)).toEqual(["vanilla"]);
    expect(packs[0].dp.debug).toEqual({});
  });

  it("takes the version from the entry, and refuses it in both places", async () => {
    const { packs } = await loadPack({ root: fixture("entry"), mode: "prod" });
    expect(packs[0].dp.version).toBe(v1_21_4);
    await expect(
      loadPack({ root: fixture("both"), mode: "prod" }),
    ).rejects.toThrow(/both/);
  });
});

describe("extra packs", () => {
  const tools = `packs: [{ name: "tools", entry: "src/pack.ts", dev: true }, { name: "extra", entry: "src/pack.ts", out: { datapack: "elsewhere/extra" } }],`;
  const names = (packs: { name: string; target: string }[]) =>
    packs.filter((pack) => pack.target === "vanilla").map((pack) => pack.name);

  it("builds each beside the main pack, under its own name", async () => {
    const root = fixture("config", tools);
    const { packs } = await loadPack({ root, mode: "dev" });
    expect(names(packs)).toEqual(["Fixture", "tools", "extra"]);
    const [tool, toolPaper] = packs.filter((pack) => pack.name === "tools");
    expect(tool.dp.name).toBe("tools");
    expect(tool.out.datapack).toBe(path.join(root, "saves/w/datapacks/tools"));
    expect(toolPaper.out.datapack).toBe(path.join(root, "saves/w/datapacks/tools-paper"));
    expect(packs.find((pack) => pack.name === "extra")!.out.datapack).toBe(
      path.join(root, "elsewhere/extra"),
    );
    expect(tool.out.resourcePack).toBeUndefined();
  });

  it("leaves dev packs out of prod", async () => {
    const { packs } = await loadPack({ root: fixture("config", tools), mode: "prod" });
    expect(names(packs)).toEqual(["Fixture", "extra"]);
  });

  it("--pack builds only the named ones; --out then gets a folder per pack", async () => {
    const root = fixture("config", tools);
    const only = await loadPack({ root, mode: "dev", pack: ["tools"], out: "/ci/out" });
    expect(names(only.packs)).toEqual(["tools"]);
    expect(only.packs[0].out.datapack).toBe("/ci/out");
    const both = await loadPack({ root, mode: "dev", pack: ["tools", "extra"], out: "/ci/out" });
    expect(both.packs[0].out.datapack).toBe("/ci/out/tools");
    await expect(loadPack({ root, mode: "dev", pack: ["nope"] })).rejects.toThrow(/unknown --pack/);
  });

  it("refuses two packs with one name", async () => {
    const root = fixture("config", `packs: [{ name: "Fixture", entry: "src/pack.ts" }],`);
    await expect(loadPack({ root, mode: "dev" })).rejects.toThrow(/two packs/);
  });
});

describe("helix report --json", () => {
  it("prints findings with the TS line that emitted them, even in prod", async () => {
    const root = fixture();
    (globalThis as Record<string, unknown>).__fixtureSelector = Selector;
    fs.writeFileSync(
      path.join(root, "src/pack.ts"),
      `export default (dp: any) => dp.public("scan").build(() => {
  console.log("pack noise");
  (globalThis as any).__fixtureSelector.allEntities().tag("x").kill();
});`,
    );
    vi.spyOn(process, "cwd").mockReturnValue(root);
    const stdout: string[] = [];
    vi.spyOn(console, "log").mockImplementation(
      (text: string) => void stdout.push(text),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(
        await runCli([
          "report",
          "--json",
          "--prod",
          "--strict",
          "--target",
          "vanilla",
        ]),
      ).toBe(1);
    } finally {
      vi.restoreAllMocks();
    }
    expect(stdout).toHaveLength(1);
    const { packs } = JSON.parse(stdout[0]);
    expect(packs[0].lints[0]).toMatchObject({
      rule: "missing-type",
      fn: "scan",
    });
    expect(packs[0].lints[0].source).toMatch(/^src\/pack\.ts:3:\d+$/);
  });
});
