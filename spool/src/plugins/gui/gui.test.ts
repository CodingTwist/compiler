import { describe, it, expect } from "vitest";
import {
  buildDatapack,
  Datapack,
  v26_3,
  Item,
  ItemModel,
  Objective,
  Pos,
  Range,
  Selector,
} from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type { GuiHost, GuiSpec } from ".";
import { installKit } from "../../kit";
import { raycast } from "../raycast";
import { gui } from ".";

installKit([raycast, gui]);

type Keys = "base" | "out" | "strip";
const spec = (over: Partial<GuiSpec<Keys>> = {}): GuiSpec<Keys> => ({
  title: "Bench",
  filler: Item.GRAY_STAINED_GLASS_PANE.hideTooltip(),
  slots: {
    base: { at: 10, accepts: Item.CROSSBOW },
    out: { at: 16, output: true },
    strip: { at: 24, button: Item.BARRIER, onClick: (asPlayer) => asPlayer.say("strip") },
  },
  preview: (_asPlayer, slots, host) => void host.slot(slots.out).replace(host.slot(slots.base)),
  ...over,
});

function build(...names: string[]) {
  const dp = new Datapack("test", v26_3);
  const guis = names.map((name) => dp.gui(name, spec()));
  const report = dp.report();
  return { dp, guis, report };
}

describe("dp.gui", () => {
  it("rejects bad layouts", () => {
    const dp = new Datapack("test", v26_3);
    const filler = () => Item.STONE;
    expect(() =>
      dp.gui("a", {
        title: "a",
        filler: filler(),
        slots: { x: { at: 27, output: true } },
      }),
    ).toThrow("outside 0-26");
    expect(() =>
      dp.gui("b", {
        title: "b",
        filler: filler(),
        slots: { x: { at: 1, output: true }, y: { at: 1, output: true } },
      }),
    ).toThrow("overlaps");
    expect(() =>
      dp.gui("c", {
        title: "c",
        filler: filler(),
        slots: { x: { at: 1, output: true }, y: { at: 2, output: true } },
      }),
    ).toThrow("only one output");
  });

  it("gives an empty barrel placer marked as this GUI's", () => {
    const dp = new Datapack("test", v26_3);
    const bench = dp.gui("bench", spec());
    dp.public("place").build((asCaller) =>
      asCaller.item().replaceBlockWith(Pos.here(), "container.0", bench.placer),
    );
    dp.report();
    const placer = dp.files
      .get("place")!
      .replace("item replace block ~ ~ ~ container.0 with ", "");
    expect(placer).toMatch(
      /^minecraft:barrel\[item_name=.*custom_data=\{gui:"bench"\}\]$/,
    );
    expect(placer).not.toContain("container=");
  });

  it("draws the background, then a ghost of each socket's item at its slot, then the title", () => {
    const dp = new Datapack("test", v26_3);
    const slots = {
      base: {
        at: 10,
        accepts: Item.CROSSBOW,
        ghost: "minecraft:item/crossbow_standby",
      },
      ammo: { at: 6, accepts: Item.ARROW },
      mod: { at: 12, accepts: Item.IRON_NUGGET.model("minecraft:spyglass") },
      any: { at: 13, accepts: Item.tag("minecraft:arrows") },
      out: { at: 16, output: true as const },
    };
    const bench = dp.gui("bench", {
      ...spec(),
      background: "test:gui/bench.png",
      slots,
    });
    dp.public("place").build((asCaller) =>
      asCaller.item().replaceBlockWith(Pos.here(), "container.0", bench.placer),
    );
    dp.report();

    type Provider = {
      type: string;
      file?: string;
      ascent?: number;
      chars?: string[];
      advances?: Record<string, number>;
    };
    const { providers } = dp.resourceFileDefs.get("font/spool_gui") as {
      providers: Provider[];
    };
    const glyph = (file: string) => providers.find((provider) => provider.file === file)!;
    expect(glyph("test:gui/bench.png").ascent).toBe(13);
    const baked = (kind: string, id: string) =>
      `test:spool_gui/${kind}/${id}_40.png`;
    expect(glyph(baked("item", "minecraft/arrow")).ascent).toBe(-5);
    expect(
      glyph(baked("texture", "minecraft/item/crossbow_standby")).ascent,
    ).toBe(-23);
    expect(glyph(baked("item", "minecraft/spyglass"))).toBeDefined();
    expect(
      dp.vanillaTextureDefs.get("spool_gui/item/minecraft/spyglass_40"),
    ).toEqual({
      from: { item: "minecraft:spyglass" },
      opacity: 0.4,
      fullWidth: true,
    });
    expect(providers.filter((provider) => provider.type === "bitmap")).toHaveLength(4);

    // Walk the title's glyphs: each ghost must start where its slot's item draws.
    const advances = providers.find((provider) => provider.type === "space")!.advances!;
    const width = (char: string) =>
      advances[char] ?? (char === glyph("test:gui/bench.png").chars![0] ? 177 : 17);
    const name = JSON.parse(menuName(dp).replace(/([{,])(\w+):/g, '$1"$2":'));
    const [art, ghosts] = name.extra
      .slice(1)
      .map((provider: { text: string }) => [...provider.text]);
    let x = 8;
    for (const char of art) x += width(char);
    const drawn: Record<string, number> = {};
    for (const char of ghosts) {
      if (!(char in advances))
        drawn[providers.find((provider) => provider.chars?.includes(char))!.file!] = x;
      x += width(char);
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
    dp.public("put").build((asCaller) => bench.place(asCaller));
    dp.report();
    const line = dp.files.get("put")!;
    expect(line).toMatch(
      /^setblock ~ ~ ~ minecraft:barrel\{CustomName:.*Items:\[\{Slot:0b,id:"minecraft:gray_stained_glass_pane"/,
    );
    expect(line).toContain('{Slot:24b,id:"minecraft:barrier"');
  });

  it("shares the open check across GUIs and gives each its own marker loop", () => {
    const { dp } = build("bench", "forge");
    expect(dp.files.get("zzzplugin/gui/init")).toContain(
      "gui.opened minecraft.custom:minecraft.open_barrel",
    );
    const tick = dp.files.get("zzzplugin/gui/tick")!.split("\n");
    expect(tick.filter((line) => line.includes("gui.opened"))).toHaveLength(1);
    expect(tick.filter((line) => line.includes("tag=gui.bench,"))).toHaveLength(1);
    expect(tick.filter((line) => line.includes("tag=gui.forge,"))).toHaveLength(1);
    const hit = dp.files.get("zzzplugin/gui/hit")!.split("\n");
    expect(hit).toHaveLength(8);
    // Each opener is linked to the barrel's marker, which gets an id the first time.
    expect(
      hit.filter((line) =>
        line.includes(
          "run scoreboard players operation @s gui.view = @e[distance=..0.1,tag=gui.bench,limit=1",
        ),
      ),
    ).toHaveLength(1);
    expect(dp.files.get("zzzplugin/gui/open")).toContain(
      "scoreboard players reset @s gui.view",
    );
  });

  it("checks every cell in reach when its placer is placed", () => {
    const { dp } = build("bench");
    expect(dp.files.get("zzzprivate/bench/place")).toContain(
      "anchored eyes positioned ^ ^ ^ run function test:zzzplugin/gui/scan",
    );
    const trigger = [...buildDatapack(dp)].find(([file]) =>
      file.endsWith("advancement/zzzprivate/bench/place.json"),
    )![1];
    const tool =
      JSON.parse(trigger).criteria.trigger.conditions.location.terms[1]
        .predicate;
    expect(tool).toEqual({
      items: "minecraft:barrel",
      components: { "minecraft:custom_data": '{gui:"bench"}' },
    });
    const scan = dp.files.get("zzzplugin/gui/scan")!.split("\n");
    expect(scan).toHaveLength(967);
    expect(scan[0]).toBe(
      "execute positioned ~-5 ~-3 ~-2 if block ~ ~ ~ minecraft:barrel run function test:zzzprivate/bench/anchor",
    );
  });

  it("shows its look on a display over each placed barrel, and gives the placer back when broken", () => {
    const dp = new Datapack("test", v26_3);
    const look = dp.itemDefinition("bench", ItemModel.empty());
    const bench = dp.gui("bench", spec({ look }));
    dp.public("give").build(() => Selector.self().inventory.give(bench.placer));
    dp.report();
    expect(dp.files.get("give")).toContain('item_model="test:bench"');
    const anchor = dp.files.get("zzzprivate/bench/anchor")!;
    // Fills a marked, empty barrel, then names it and gives it a display.
    expect(anchor.split("\n")[0]).toMatch(
      /^execute if block ~ ~ ~ minecraft:barrel\{components:\{"minecraft:custom_data":\{gui:"bench"\}\}\} unless items block ~ ~ ~ container\.\* \* run data merge block ~ ~ ~ \{CustomName:.*Items:\[/,
    );
    expect(anchor.split("\n")[1]).toMatch(
      /^execute if items block ~ ~ ~ container\.\d+ .* run data merge block ~ ~ ~ \{CustomName:/,
    );
    expect(anchor).toContain("summon minecraft:item_display ~ ~ ~");
    expect(anchor).toContain('Tags:["gui.bench.skin"]');
    expect(anchor).toContain('item_model":"test:bench"');
    expect(dp.files.get("zzzplugin/gui/tick")).toContain(
      "execute as @e[tag=gui.bench.skin,type=minecraft:item_display] at @s unless block ~ ~-1 ~ minecraft:barrel run function test:zzzprivate/bench/broken",
    );
    const spilled = dp.files.get("zzzprivate/bench/spilled")!.split("\n");
    expect(spilled[0]).toMatch(
      /^execute if items entity @s contents minecraft:barrel\[custom_name=.*\] run item replace entity @s contents with minecraft:barrel\[.*custom_data=\{gui:"bench"\}\]$/,
    );
    expect(spilled.filter((line) => line.endsWith("run kill @s"))).toHaveLength(2);
  });

  it("runs slot checks only while the barrel is open, checking the take before the preview", () => {
    const { dp } = build("bench");
    const tick = dp.files.get("zzzprivate/bench/tick")!.split("\n");
    expect(tick[0]).toBe(
      "execute unless block ~ ~ ~ minecraft:barrel[open=true] run return run function test:zzzprivate/bench/close",
    );
    expect(tick.find((line) => line.includes("#count"))).toContain(
      "container.* minecraft:gray_stained_glass_pane",
    );
    const take = tick.findIndex((line) =>
      line.endsWith("run function test:zzzprivate/bench/take"),
    );
    const preview = tick.indexOf(
      "item replace block ~ ~ ~ container.16 from block ~ ~ ~ container.10",
    );
    expect(take).toBeGreaterThan(0);
    expect(preview).toBeGreaterThan(take);
  });

  it("takes one from each socket when the result is taken", () => {
    const { dp } = build("bench");
    expect(dp.files.get("zzzprivate/bench/take")).toContain(
      "item modify block ~ ~ ~ container.10 test:consume_one",
    );
  });

  it("tags whoever took a button as the clicker before clearing it", () => {
    const dp = new Datapack("test", v26_3);
    const strip = {
      at: 24,
      button: Item.BARRIER,
      onClick: (asCaller: FunctionContext, _host: GuiHost, who: Selector) =>
        void who.kill(),
    };
    dp.gui("bench", spec({ slots: { ...spec().slots, strip } }));
    dp.report();
    const check = dp.files.get("zzzprivate/bench/clicker_0")!.split("\n");
    expect(
      check.map(
        (line) => line.match(/entity @s (\S+) .* run tag @s add gui.clicker$/)![1],
      ),
    ).toEqual(["player.cursor", "container.*", "weapon.offhand"]);
    const press = dp.files.get("zzzprivate/bench/press_0")!.split("\n");
    const mark = press.findIndex((line) =>
      line.endsWith("run function test:zzzprivate/bench/clicker_0"),
    );
    expect(mark).toBeGreaterThan(-1);
    expect(mark).toBeLessThan(press.findIndex((line) => line.startsWith("clear ")));
    expect(press).toContain("kill @a[tag=gui.clicker,limit=1]");
    expect(press.at(-1)).toBe("tag @a[tag=gui.clicker] remove gui.clicker");
  });

  it("carries a hidden chest minecart at the eyes of a player holding the item", () => {
    const dp = new Datapack("test", v26_3);
    const wand = dp.gui("bench", spec()).carry(Item.STICK);
    const report = dp.report();
    expect(report.warnings).toEqual([]);
    expect(report.lints).toEqual([]);
    expect(dp.files.get("zzzplugin/gui/tick")).toMatch(
      /as @a\[predicate=test:zzz\/holding\/stick_\w+\] at @s run function/,
    );
    const spawn = dp.files.get("zzzprivate/bench/cart/spawn")!;
    expect(spawn).toMatch(
      /^summon minecraft:chest_minecart ~ ~ ~ \{.*DisplayState:\{id:"minecraft:cave_air"\}/,
    );
    expect(spawn).toContain('Passengers:[{id:"minecraft:marker"}]');
    const carried = dp.files.get("zzzprivate/bench/cart/carried")!;
    expect(carried).toContain(
      "item replace entity @s container.16 from entity @s container.10",
    );
    expect(carried).toContain(
      "on passengers run data modify entity @s data.out set from storage gui:cart out",
    );
    void wand;
  });

  it("carries for an offhand item under its own predicate", () => {
    const dp = new Datapack("test", v26_3);
    dp.gui("bench", spec()).carry(Item.CROSSBOW, { slot: "offhand" });
    expect(dp.report().lints).toEqual([]);
    expect(dp.files.get("zzzplugin/gui/tick")).toMatch(
      /as @a\[predicate=test:zzz\/holding\/crossbow_offhand_\w+\]/,
    );
  });

  it("with sneak, keeps an unsneaked cart only while the look the marker kept still matches", () => {
    const dp = new Datapack("test", v26_3);
    const bow = Item.CROSSBOW;
    dp.gui("bench", spec()).carry(bow, { sneak: true });
    const report = dp.report();
    expect(report.warnings).toEqual([]);
    expect(report.lints).toEqual([]);
    expect(dp.files.get("zzzprivate/bench/cart/carry")).toContain(
      "store success score #sneak gui.owner if entity @s[predicate=test:zzz/sneaking]",
    );
    expect(dp.files.get("zzzprivate/bench/cart/owned")).toContain(
      "on passengers positioned as @s positioned ^ ^ ^1 rotated as @s positioned ^ ^ ^-1 if entity @s[distance=..0.001] on vehicle at @s run function",
    );
    expect(dp.files.get("zzzprivate/bench/cart/carried")).toContain(
      "on passengers run rotate @s ~ ~",
    );
  });

  it("builds with no report warnings or lints", () => {
    const { report } = build("bench");
    expect(report.warnings).toEqual([]);
    expect(report.lints).toEqual([]);
  });
});

describe("dp.gui edit barrel", () => {
  const slots = new Objective("t.slots");
  const editSpec = (): GuiSpec<"item" | "a" | "b"> => ({
    title: "Editor",
    filler: Item.GRAY_STAINED_GLASS_PANE.hideTooltip(),
    locked: Item.BARRIER.hideTooltip(),
    slots: {
      item: { at: 10, accepts: Item.STICK, single: true },
      a: { at: 3, accepts: Item.IRON_NUGGET, single: true },
      b: {
        at: 4,
        accepts: Item.IRON_NUGGET,
        single: true,
        open: slots.score(Selector.self()).matches(Range.atLeast(2)),
      },
    },
    edit: {
      show: "item",
      load: (asPlayer) => asPlayer.say("load"),
      save: (asPlayer) => asPlayer.say("save"),
      unload: (asPlayer) => asPlayer.say("unload"),
      onLeave: (asPlayer) => asPlayer.say("leave"),
    },
  });

  it("rejects an output slot, and an open check with no locked item", () => {
    const dp = new Datapack("test", v26_3);
    expect(() =>
      dp.gui("a", {
        ...editSpec(),
        slots: { ...editSpec().slots, out: { at: 16, output: true } },
      }),
    ).toThrow("no output slot");
    expect(() => dp.gui("b", { ...editSpec(), locked: undefined })).toThrow(
      "needs a `locked` item",
    );
  });

  it("loads an arriving item, saves it every tick and locks a closed socket", () => {
    const dp = new Datapack("test", v26_3, undefined, {
      optimize: { inline: false },
    });
    dp.gui("ed", editSpec());
    const report = dp.report();
    const tick = dp.files.get("zzzprivate/ed/tick")!;
    expect(tick).toContain(
      "execute unless score @s t.slots matches 2.. unless items block ~ ~ ~ container.4 minecraft:barrier",
    );
    expect(tick).toMatch(
      /store success score #changed gui\.work run data modify entity @s data\.out set from block ~ ~ ~ Items\[\{Slot:10b\}\]/,
    );
    expect(tick).toContain("run function test:zzzprivate/ed/arrive");
    expect(tick).toContain("run function test:zzzprivate/ed/save");
    expect(dp.files.get("zzzprivate/ed/arrive")!.split("\n")).toContain(
      "say load",
    );
    expect(dp.files.get("zzzprivate/ed/save")).toContain("say save");
    expect(dp.files.get("zzzprivate/ed/give_back")).toContain(
      "function test:zzzprivate/ed/save",
    );
    expect(dp.files.get("zzzprivate/ed/spilled_edit")).toContain("say unload");
    expect(report.warnings).toEqual([]);
    expect(report.lints).toEqual([]);
  });
});

/** The JSON of the placer's `custom_name`, from a `place` function. */
function menuName(dp: Datapack): string {
  const line = dp.files.get("zzzprivate/bench/anchor")!;
  const start = line.indexOf("CustomName:") + "CustomName:".length;
  let depth = 0;
  for (let i = start; i < line.length; i++) {
    if (line[i] === "{") depth++;
    else if (line[i] === "}" && --depth === 0) return line.slice(start, i + 1);
  }
  throw new Error("no CustomName");
}
