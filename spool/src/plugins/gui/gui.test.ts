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
