import { NbtPath } from "../../../values/nbt/path";
import { Storage } from "../../../values/storage";
import { describe, expect, it } from "vitest";
import {
  Byte,
  Datapack,
  Id,
  Item,
  ItemData,
  Pos,
  Selector,
  Slot,
  StorageData,
  type StoredStack,
} from "../../../../index";
import { v26_3 } from "../../../../versions/profiles";
import { buildDatapack } from "../../../codegen/codegen";
import { Sim } from "../../../sim";

type Bag = { mag?: StoredStack[]; pick?: number };
const Bow = ItemData<Bag>(Item.CROSSBOW);
const bag = () => StorageData<Bag>(new Storage("t:bag"));

/** The built pack with one public function `f`. */
function pack(
  body: Parameters<ReturnType<Datapack["createFunction"]>["build"]>[0],
) {
  const dp = new Datapack("t", v26_3, undefined, {
    optimize: { inline: false },
  });
  dp.public("f").build(body);
  return buildDatapack(dp);
}
const text = (files: Map<string, string>) =>
  files.get("data/t/function/f.mcfunction")!.trim();

describe("item lists", () => {
  it("take counts down and drops an empty stack", () => {
    const sim = new Sim(pack(() => void bag().mag.slot(7).take(1)));
    sim.run(
      'data modify storage t:bag mag set value [{Slot:7b,id:"minecraft:arrow",count:2},{Slot:8b,id:"minecraft:arrow",count:1}]',
    );
    sim.run("function t:f");
    expect(sim.storage("t:bag").mag).toEqual([
      { Slot: 7, id: "minecraft:arrow", count: 1 },
      { Slot: 8, id: "minecraft:arrow", count: 1 },
    ]);
    sim.run("function t:f");
    expect(sim.storage("t:bag").mag).toEqual([
      { Slot: 8, id: "minecraft:arrow", count: 1 },
    ]);
    expect(sim.errors).toEqual([]);
  });

  it("put starts a stack in an empty slot, then adds to it", () => {
    const sim = new Sim(pack(() => void bag().mag.slot(6).put(Item.ARROW, 3)));
    sim.run("function t:f");
    expect(sim.storage("t:bag").mag).toEqual([
      { Slot: 6, id: "minecraft:arrow", count: 3 },
    ]);
    sim.run("function t:f");
    expect(sim.storage("t:bag").mag).toEqual([
      { Slot: 6, id: "minecraft:arrow", count: 6 },
    ]);
  });

  it("reads and writes a block's items, and checks and stores into them", () => {
    const out = text(
      pack((asCaller) => {
        const items = asCaller.block(Pos.here()).items();
        items.append(bag().mag);
        items.append(bag().mag.index(0));
        asCaller.if(
          items.slot(3).exists(),
          () => void items.slot(3).count.set(asCaller.let()),
        );
      }),
    );
    expect(out.split("\n")).toEqual([
      "data modify block ~ ~ ~ Items append from storage t:bag mag[]",
      "data modify block ~ ~ ~ Items append from storage t:bag mag[0]",
      "execute if data block ~ ~ ~ Items[{Slot:3b}] store result block ~ ~ ~ Items[{Slot:3b}].count int 1 run scoreboard players get #f.0 helix.var",
    ]);
  });

  it("appends every stack of another list", () => {
    const out = text(
      pack(() => void Selector.self().data.items().append(bag().mag)),
    );
    expect(out).toBe(
      "data modify entity @s Items append from storage t:bag mag[]",
    );
  });
});

describe("held item data", () => {
  it("edit reads custom_data, then copies back only the touched keys", () => {
    const out = text(
      pack(() =>
        Bow.in(Selector.self(), Slot.OFFHAND).edit(
          (data) => void data.mag.slot(6).remove(),
        ),
      ),
    );
    expect(out.split("\n")).toEqual([
      "data remove storage helix:item_data data",
      'data modify storage helix:item_data data set from entity @s equipment.offhand.components."minecraft:custom_data"',
      "data remove storage helix:item_data data.mag[{Slot:6b}]",
      'item modify entity @s weapon.offhand {type:"minecraft:copy_custom_data",source:{type:"minecraft:storage",source:"helix:item_data"},ops:[{source:"data.mag",target:"mag",op:"replace"}]}',
    ]);
  });

  it("reads and writes an item in a container block's slot", () => {
    const out = text(
      pack(() =>
        Bow.in(Pos.here(), Slot.container(10)).edit(
          (data) => void data.pick.set(2),
        ),
      ),
    );
    expect(out.split("\n")).toEqual([
      "data remove storage helix:item_data data",
      'data modify storage helix:item_data data set from block ~ ~ ~ Items[{Slot:10b}].components."minecraft:custom_data"',
      "data modify storage helix:item_data data.pick set value 2",
      'item modify block ~ ~ ~ container.10 {type:"minecraft:copy_custom_data",source:{type:"minecraft:storage",source:"helix:item_data"},ops:[{source:"data.pick",target:"pick",op:"replace"}]}',
    ]);
    expect(() =>
      pack(() => Bow.in(Pos.here(), Slot.MAINHAND).edit(() => {})),
    ).toThrow("only container.<n>");
  });

  it("edits can't nest", () => {
    const hand = Bow.in(Selector.self(), Slot.MAINHAND);
    expect(() => pack(() => hand.edit(() => hand.edit(() => {})))).toThrow(
      "can't nest",
    );
  });

  it("is checks the item's data; set merges into it inline", () => {
    const hand = Bow.in(Selector.self(), Slot.MAINHAND);
    const out = text(
      pack(
        (asCaller) =>
          void asCaller.if(
            hand.is({ pick: 1 }),
            () => void hand.set({ pick: 2 }),
          ),
      ),
    );
    expect(out).toBe(
      'execute if items entity @s weapon.mainhand minecraft:crossbow[custom_data~{pick:1}] run item modify entity @s weapon.mainhand {type:"minecraft:set_custom_data",tag:"{pick:2}"}',
    );
  });

  it("show prints the item's custom_data in chat", () => {
    const out = text(
      pack(() => Bow.in(Selector.self(), Slot.MAINHAND).show(Selector.self())),
    );
    expect(out).toBe(
      'tellraw @s {"nbt":"SelectedItem.components.\\"minecraft:custom_data\\"","entity":"@s"}',
    );
  });
});

describe("item slots", () => {
  it("lacks and enchant render as unless items and an inline modifier", () => {
    const hand = Selector.self().slot(Slot.MAINHAND);
    const out = text(
      pack(
        (asCaller) =>
          void asCaller.if(
            hand.lacks(Item.BOW),
            () => void hand.enchant(Id("t:x") as never, 2),
          ),
      ),
    );
    expect(out).toBe(
      'execute unless items entity @s weapon.mainhand minecraft:bow run item modify entity @s weapon.mainhand {type:"minecraft:set_enchantments",enchantments:{"t:x":2}}',
    );
  });

  it("reaches a block's slot and copies between slots", () => {
    const box = Pos.here().slot(Slot.container(0));
    const hand = Selector.self().slot(Slot.MAINHAND);
    const out = text(
      pack(
        (asCaller) =>
          void asCaller.if(box.has(Item.ANY), () => void hand.replace(box)),
      ),
    );
    expect(out).toBe(
      "execute if items block ~ ~ ~ container.0 * run item replace entity @s weapon.mainhand from block ~ ~ ~ container.0",
    );
  });

  it("stores a byte Slot", () => {
    expect(bag().mag.slot(3).path.render()).toBe(
      `mag[{Slot:${Byte(3).render()}}]`,
    );
  });
});

describe("HeldData.switch", () => {
  it("checks every value but the first, which runs for no match", () => {
    const files = pack(() =>
      Bow.in(Selector.self(), Slot.MAINHAND).switch(
        "pick",
        [0, 1, 2],
        (pick, asCaller) => asCaller.say(`k${pick}`),
      ),
    );
    const all = [...files.values()].join("\n");
    expect(all).toContain("custom_data~{pick:1}");
    expect(all).toContain("custom_data~{pick:2}");
    expect(all).not.toContain("custom_data~{pick:0}");
    for (const pick of [0, 1, 2]) expect(all).toContain(`say k${pick}`);
  });
});

describe("nested fields and lists", () => {
  type Game = {
    boss: { hp: number };
    players: { hp?: number }[];
    nums: number[];
  };
  const game = () => StorageData<Game>(new Storage("t:game"));

  it("reaches nested compound fields", () => {
    expect(text(pack(() => void game().boss.hp.set(3)))).toBe(
      "data modify storage t:game boss.hp set value 3",
    );
  });

  it("forEach runs the body once per element and leaves the list alone", () => {
    const sim = new Sim(
      pack(() =>
        game().nums.forEach((asCaller, num) =>
          asCaller
            .storage(new Storage("t:out"))
            .append(NbtPath("seen"), num.ref()),
        ),
      ),
    );
    sim.run("data modify storage t:game nums set value [1,2,3]");
    sim.run("function t:f");
    expect(sim.storage("t:out").seen).toEqual([1, 2, 3]);
    expect(sim.storage("t:game").nums).toEqual([1, 2, 3]);
    expect(sim.errors).toEqual([]);
  });

  it("nested forEach walks separate copies; elements have typed fields", () => {
    const out = [
      ...pack(() =>
        game().players.forEach((_, player) => {
          player.hp.set(20);
          game().nums.forEach(() => {});
        }),
      ).entries(),
    ]
      .filter(([file]) => file.endsWith(".mcfunction"))
      .map(([, content]) => content)
      .join("\n");
    expect(out).toContain("helix:each f_0");
    expect(out).toContain("helix:each f_1");
    expect(out).toContain(
      "data modify storage helix:each f_0[0].hp set value 20",
    );
  });
});

describe("string slices", () => {
  type Input = { text: string; first: string };
  const input = () => StorageData<Input>(new Storage("t:in"));

  it("set a value to part of a string", () => {
    const files = pack(() => {
      input().first.set(input().text.slice(0, 1));
      input().text.set(input().text.slice(1));
    });
    expect(text(files)).toBe(
      [
        "data modify storage t:in first set string storage t:in text 0 1",
        "data modify storage t:in text set string storage t:in text 1",
      ].join("\n"),
    );
    const sim = new Sim(files);
    sim.run('data modify storage t:in text set value "hey"');
    sim.run("function t:f");
    expect(sim.errors).toEqual([]);
  });
});
