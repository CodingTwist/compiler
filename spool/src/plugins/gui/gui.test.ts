import { describe, it, expect } from "vitest";
import { Datapack, v26_3, Item, Pos } from "helix";
import type { GuiSpec } from ".";
import { installKit } from "../../kit";
import { raycast } from "../raycast";
import { gui } from ".";

installKit([raycast, gui]);

type Keys = "base" | "out" | "strip";
const spec = (over: Partial<GuiSpec<Keys>> = {}): GuiSpec<Keys> => ({
  title: "Bench",
  filler: Item("minecraft:gray_stained_glass_pane").hideTooltip(),
  slots: {
    base: { at: 10, accepts: Item("minecraft:crossbow") },
    out: { at: 16, output: true },
    strip: { at: 24, button: Item("minecraft:barrier"), onClick: (ctx) => ctx.say("strip") },
  },
  preview: (ctx, s, host) => host.copy(ctx, s.out, s.base),
  ...over,
});

function build(...names: string[]) {
  const dp = new Datapack("test", v26_3);
  const guis = names.map((n) => dp.gui(n, spec()));
  const report = dp.report();
  return { dp, guis, report };
}

describe("dp.gui", () => {
  it("rejects bad layouts", () => {
    const dp = new Datapack("test", v26_3);
    const filler = () => Item("minecraft:stone");
    expect(() => dp.gui("a", { title: "a", filler: filler(), slots: { x: { at: 27, output: true } } })).toThrow("outside 0-26");
    expect(() =>
      dp.gui("b", { title: "b", filler: filler(), slots: { x: { at: 1, output: true }, y: { at: 1, output: true } } }),
    ).toThrow("overlaps");
    expect(() =>
      dp.gui("c", { title: "c", filler: filler(), slots: { x: { at: 1, output: true }, y: { at: 2, output: true } } }),
    ).toThrow("only one output");
  });

  it("gives a named barrel placer holding marked, unstackable filler and buttons", () => {
    const dp = new Datapack("test", v26_3);
    const bench = dp.gui("bench", spec());
    dp.public("place").build((ctx) => ctx.item().replaceBlockWith(Pos.here(), "container.0", bench.placer));
    dp.report();
    const placer = dp.files.get("place")!.replace("item replace block ~ ~ ~ container.0 with ", "");
    expect(placer).toMatch(/^minecraft:barrel\[custom_name=.*container=\[/);
    expect(placer).toContain('{slot:0,item:{id:"minecraft:gray_stained_glass_pane"');
    expect(placer).toContain('{slot:24,item:{id:"minecraft:barrier"');
    expect(placer).not.toContain("slot:10,");
    expect(placer.match(/custom_data/g)).toHaveLength(25);
    expect(placer.match(/"minecraft:max_stack_size":1/g)).toHaveLength(25);
  });

  it("draws the background, then a ghost of each socket's item at its slot, then the title", () => {
    const dp = new Datapack("test", v26_3);
    const slots = {
      base: { at: 10, accepts: Item("minecraft:crossbow"), ghost: "minecraft:item/crossbow_standby" },
      ammo: { at: 6, accepts: Item("minecraft:arrow") },
      mod: { at: 12, accepts: Item("minecraft:iron_nugget").model("minecraft:spyglass") },
      any: { at: 13, accepts: Item("#minecraft:arrows") },
      out: { at: 16, output: true as const },
    };
    const bench = dp.gui("bench", { ...spec(), background: "test:gui/bench.png", slots });
    dp.public("place").build((ctx) => ctx.item().replaceBlockWith(Pos.here(), "container.0", bench.placer));
    dp.report();

    type Provider = { type: string; file?: string; ascent?: number; chars?: string[]; advances?: Record<string, number> };
    const { providers } = dp.resourceFileDefs.get("font/spool_gui") as { providers: Provider[] };
    const glyph = (file: string) => providers.find((p) => p.file === file)!;
    expect(glyph("test:gui/bench.png").ascent).toBe(13);
    const baked = (kind: string, id: string) => `test:spool_gui/${kind}/${id}_40.png`;
    expect(glyph(baked("item", "minecraft/arrow")).ascent).toBe(-5);
    expect(glyph(baked("texture", "minecraft/item/crossbow_standby")).ascent).toBe(-23);
    expect(glyph(baked("item", "minecraft/spyglass"))).toBeDefined();
    expect(dp.vanillaTextureDefs.get("spool_gui/item/minecraft/spyglass_40")).toEqual({ from: { item: "minecraft:spyglass" }, opacity: 0.4, fullWidth: true });
    expect(providers.filter((p) => p.type === "bitmap")).toHaveLength(4);

    // Walk the title's glyphs: each ghost must start where its slot's item draws.
    const advances = providers.find((p) => p.type === "space")!.advances!;
    const width = (c: string) => advances[c] ?? (c === glyph("test:gui/bench.png").chars![0] ? 177 : 17);
    const name = JSON.parse(placerName(dp));
    const [art, ghosts] = name.extra.slice(1).map((p: { text: string }) => [...p.text]);
    let x = 8;
    for (const c of art) x += width(c);
    const drawn: Record<string, number> = {};
    for (const c of ghosts) {
      if (!(c in advances)) drawn[providers.find((p) => p.chars?.includes(c))!.file!] = x;
      x += width(c);
    }
    expect(drawn).toEqual({
      [baked("item", "minecraft/arrow")]: 8 + 18 * 6,
      [baked("texture", "minecraft/item/crossbow_standby")]: 8 + 18,
      [baked("item", "minecraft/spyglass")]: 8 + 18 * 3,
    });
    expect(x).toBe(8);
    expect(name.extra[3]).toEqual({ text: "Bench" });
  });

  it("places a named barrel holding the same filler and buttons", () => {
    const dp = new Datapack("test", v26_3);
    const bench = dp.gui("bench", spec());
    dp.public("put").build((ctx) => bench.place(ctx));
    dp.report();
    const line = dp.files.get("put")!;
    expect(line).toMatch(/^setblock ~ ~ ~ minecraft:barrel\{CustomName:.*Items:\[\{Slot:0b,id:"minecraft:gray_stained_glass_pane"/);
    expect(line).toContain('{Slot:24b,id:"minecraft:barrier"');
  });

  it("shares the open check across GUIs and gives each its own marker loop", () => {
    const { dp } = build("bench", "forge");
    expect(dp.files.get("zzzplugin/gui/init")).toContain("gui.opened minecraft.custom:minecraft.open_barrel");
    const tick = dp.files.get("zzzplugin/gui/tick")!.split("\n");
    expect(tick.filter((l) => l.includes("gui.opened"))).toHaveLength(1);
    expect(tick.filter((l) => l.includes("tag=gui.bench"))).toHaveLength(1);
    expect(tick.filter((l) => l.includes("tag=gui.forge"))).toHaveLength(1);
    expect(dp.files.get("zzzplugin/gui/hit")!.split("\n")).toHaveLength(2);
  });

  it("runs slot checks only while the barrel is open, checking the take before the preview", () => {
    const { dp } = build("bench");
    const tick = dp.files.get("zzzprivate/bench/tick")!.split("\n");
    expect(tick[0]).toBe("execute unless block ~ ~ ~ minecraft:barrel[open=true] run return run kill @s");
    expect(tick.find((l) => l.includes("#count"))).toContain("container.* minecraft:gray_stained_glass_pane");
    const take = tick.findIndex((l) => l.endsWith("run function test:zzzprivate/bench/take"));
    const preview = tick.indexOf("item replace block ~ ~ ~ container.16 from block ~ ~ ~ container.10");
    expect(take).toBeGreaterThan(0);
    expect(preview).toBeGreaterThan(take);
  });

  it("takes one from each socket when the result is taken", () => {
    const { dp } = build("bench");
    expect(dp.files.get("zzzprivate/bench/take")).toContain("item modify block ~ ~ ~ container.10 test:consume_one");
  });

  it("carries a hidden chest minecart at the eyes of a player holding the item", () => {
    const dp = new Datapack("test", v26_3);
    const wand = dp.gui("bench", spec()).carry(Item("minecraft:stick"));
    const report = dp.report();
    expect(report.warnings).toEqual([]);
    expect(report.lints).toEqual([]);
    expect(dp.files.get("zzzplugin/gui/tick")).toMatch(/as @a\[predicate=test:zzz\/holding\/stick_\w+\] at @s run function/);
    const spawn = dp.files.get("zzzprivate/bench/cart/spawn")!;
    expect(spawn).toMatch(/^summon minecraft:chest_minecart ~ ~ ~ \{.*DisplayState:\{id:"minecraft:cave_air"\}/);
    expect(spawn).toContain('Passengers:[{id:"minecraft:marker"}]');
    const carried = dp.files.get("zzzprivate/bench/cart/carried")!;
    expect(carried).toContain("item replace entity @s container.16 from entity @s container.10");
    expect(carried).toContain("on passengers run data modify entity @s data.out set from storage gui:cart out");
    void wand;
  });

  it("carries for an offhand item under its own predicate", () => {
    const dp = new Datapack("test", v26_3);
    dp.gui("bench", spec()).carry(Item("minecraft:crossbow"), { slot: "offhand" });
    expect(dp.report().lints).toEqual([]);
    expect(dp.files.get("zzzplugin/gui/tick")).toMatch(/as @a\[predicate=test:zzz\/holding\/crossbow_offhand_\w+\]/);
  });

  it("with sneak, keeps an unsneaked cart only while the look the marker kept still matches", () => {
    const dp = new Datapack("test", v26_3);
    const bow = Item("minecraft:crossbow");
    dp.gui("bench", spec()).carry(bow, { sneak: true });
    const report = dp.report();
    expect(report.warnings).toEqual([]);
    expect(report.lints).toEqual([]);
    expect(dp.files.get("zzzprivate/bench/cart/carry")).toContain("store success score #sneak gui.owner if entity @s[predicate=test:zzz/sneaking]");
    expect(dp.files.get("zzzprivate/bench/cart/owned")).toContain(
      "on passengers positioned as @s positioned ^ ^ ^1 rotated as @s positioned ^ ^ ^-1 if entity @s[distance=..0.001] on vehicle at @s run function",
    );
    expect(dp.files.get("zzzprivate/bench/cart/carried")).toContain("on passengers run rotate @s ~ ~");
  });

  it("builds with no report warnings or lints", () => {
    const { report } = build("bench");
    expect(report.warnings).toEqual([]);
    expect(report.lints).toEqual([]);
  });
});

/** The JSON of the placer's `custom_name`, from a `place` function. */
function placerName(dp: Datapack): string {
  const line = dp.files.get("place")!;
  const start = line.indexOf("custom_name=") + "custom_name=".length;
  let depth = 0;
  for (let i = start; i < line.length; i++) {
    if (line[i] === "{") depth++;
    else if (line[i] === "}" && --depth === 0) return line.slice(start, i + 1);
  }
  throw new Error("no custom_name");
}
