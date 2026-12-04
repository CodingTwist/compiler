import { describe, it, expect } from "vitest";
import { renderValue } from "../render";
import { Block } from "../../../values/block";
import { Item } from "../../../values/item";
import {
  Blaze,
  EndCrystal,
  Marker,
  Tnt,
  Villager,
  Zombie,
} from "../../../values/entities.generated";
import { VillagerProfession } from "../../../values/resource.generated";
import { Display } from "../../../values/display";
import { Pos } from "../../../values/pos";
import { v1_20_1, v1_21_4, v26_2, v26_3 } from "../../../../versions/profiles";
import { Datapack } from "../../datapack";
import { buildDatapack } from "../../../codegen/codegen";
import { text } from "../../../frontend/nodes/text";
import { Color } from "../../../values/enums";

describe("entity NBT schemas", () => {
  it("writes a styled name as a JSON string before 1.21.5 and a compound after", () => {
    const z = Zombie({ customName: text("It's Bob").color(Color.RED) });
    expect(renderValue(z, v1_21_4)).toBe(
      `{CustomName:"{\\"text\\":\\"It's Bob\\",\\"color\\":\\"red\\"}"}`,
    );
    expect(renderValue(z, v26_2)).toBe(
      `{CustomName:{text:"It's Bob",color:"red"}}`,
    );
  });

  it("writes book pages as JSON strings before 1.21.5", () => {
    const book = Item.WRITTEN_BOOK.writtenBook("T", "A", ["one"]);
    expect(renderValue(book, v1_21_4)).toContain(
      `pages:["{\\"text\\":\\"one\\"}"]`,
    );
    expect(renderValue(book, v26_2)).toContain(`pages:[{text:"one"}]`);
    expect(
      renderValue(Item.WRITTEN_BOOK.writtenBook("T", "A", [], 3), v1_21_4),
    ).toContain("generation:3");
  });

  it("writes a renamed key in the target version's spelling", () => {
    const tnt = Tnt({ fuse: 40, tags: ["shell"] });
    expect(renderValue(tnt, v1_21_4)).toBe(`{fuse:40s,Tags:["shell"]}`);
    // 1.20.3 snake_cased it; 1.20.1 predates that.
    expect(renderValue(tnt, v1_20_1)).toBe(`{Fuse:40s,Tags:["shell"]}`);
  });

  it("drops a field the target version does not have", () => {
    const tnt = Tnt({ blockState: Block.SAND });
    expect(renderValue(tnt, v1_21_4)).toBe(
      `{block_state:{Name:"minecraft:sand"}}`,
    );
    expect(renderValue(tnt, v1_20_1)).toBe("{}");
  });

  it("writes block states as {id, properties} from 26.3", () => {
    const tnt = Tnt({ blockState: Block.OAK_LOG.state({ axis: "x" }) });
    expect(renderValue(tnt, v26_2)).toBe(
      `{block_state:{Name:"minecraft:oak_log",Properties:{axis:"x"}}}`,
    );
    expect(renderValue(tnt, v26_3)).toBe(
      `{block_state:{id:"minecraft:oak_log",properties:{axis:"x"}}}`,
    );
  });

  it("writes its own id when nested as a passenger", () => {
    expect(renderValue(Tnt({ fuse: 40 }).asPassenger(), v1_21_4)).toBe(
      `{fuse:40s,id:"minecraft:tnt"}`,
    );
  });

  it("follows a field that changed type as well as name", () => {
    expect(renderValue(Tnt({ fallDistance: 3 }), v1_21_4)).toBe(
      "{FallDistance:3.0f}",
    );
    expect(renderValue(Tnt({ fallDistance: 3 }), v26_2)).toBe(
      "{fall_distance:3.0d}",
    );
  });

  it("keeps a field whose shape changed at a version, from that version on", () => {
    expect(renderValue(EndCrystal({ beamTarget: [1, 2, 3] }), v26_3)).toBe(
      "{beam_target:[I;1,2,3]}",
    );
  });

  it("keeps a nested compound typed one level down", () => {
    expect(
      renderValue(
        Villager({
          villagerData: { level: 2, profession: VillagerProfession.FARMER },
        }),
        v1_21_4,
      ),
    ).toBe(`{VillagerData:{level:2,profession:"minecraft:farmer"}}`);
  });

  it("covers every entity, not just the interesting ones", () => {
    // A mob with no NBT of its own still gets a factory, carrying the mob base.
    expect(renderValue(Blaze({ persistenceRequired: true }), v1_21_4)).toBe(
      "{PersistenceRequired:1b}",
    );
    // ...and one with its own fields carries those too.
    expect(
      renderValue(Zombie({ isBaby: true, canBreakDoors: true }), v1_21_4),
    ).toBe("{IsBaby:1b,CanBreakDoors:1b}");
  });

  it("takes an Item straight into an equipment slot", () => {
    expect(
      renderValue(Zombie({ equipment: { mainhand: Item.CROSSBOW } }), v26_2),
    ).toBe(`{equipment:{mainhand:{id:"minecraft:crossbow",count:1}}}`);
  });

  it("renders a Display through the block_display schema, children as passengers", () => {
    const display = Display(Block.STONE)
      .add(Block.OAK_PLANKS, { translation: [0, 1, 0] })
      .named("cog");
    expect(display.toNbt().entity).toBe("minecraft:block_display");
    expect(renderValue(display.toNbt(), v26_2)).toContain(
      `Tags:["cog","cog_0"],Passengers:[{block_state:`,
    );
  });

  it("renders an item member through the item_display schema", () => {
    const rig = Display.item(Item.NETHERITE_SWORD, {}, "head")
      .add(Block.STONE)
      .named("boss");
    expect(rig.toNbt().entity).toBe("minecraft:item_display");
    const out = renderValue(rig.toNbt(), v26_2);
    expect(out).toContain(
      `item:{id:"minecraft:netherite_sword",count:1},item_display:"head"`,
    );
    // The child keeps its own type - a group may mix block and item members.
    expect(out).toContain(`id:"minecraft:block_display"`);
  });

  it("rides an interaction hitbox on the root, sized from the model bounds", () => {
    const display = Display(Block.STONE)
      .add(Block.STONE, { translation: [0, 3, 2] })
      .named("boss")
      .hitbox();
    // bounds are 1 x 4 x 3 -> width = max(x,z) = 3, height = y = 4.
    expect(renderValue(display.toNbt(), v26_2)).toContain(
      `{width:3.0f,height:4.0f,response:1b,Tags:["boss","boss_hitbox"],id:"minecraft:interaction"}`,
    );
    expect(display.hitboxSelector().toString()).toBe(
      "@e[tag=boss_hitbox,type=minecraft:interaction]",
    );
    // The hitbox is not an animatable member - only the two displays are.
    expect(display.members()).toHaveLength(2);
  });

  it("limits the hitbox selector to an absolute summon position", () => {
    const display = Display(Block.STONE)
      .named("boss")
      .hitbox(1, 1)
      .at(Pos(10.5, 64, 40.5));
    expect(display.hitboxSelector().toString()).toBe(
      "@e[x=10.5,y=64,z=40.5,distance=..1,tag=boss_hitbox,type=minecraft:interaction]",
    );
  });

  it("kills every member with one typed kill per entity type", () => {
    const display = Display.item(Item.NETHERITE_SWORD)
      .add(Block.STONE)
      .add(Block.DIRT)
      .named("rig")
      .hitbox(1, 1);
    const dp = new Datapack("p", v26_2);
    dp.public("clear").build((asCaller) => display.killAll(asCaller));
    expect(buildDatapack(dp).get("data/p/function/clear.mcfunction")).toBe(
      [
        "kill @e[tag=rig,type=minecraft:item_display]",
        "kill @e[tag=rig,type=minecraft:block_display]",
        "kill @e[tag=rig,type=minecraft:interaction]",
      ].join("\n"),
    );
    expect(display.notExist.selector.toString()).toBe(
      "@e[tag=rig_0,type=minecraft:item_display]",
    );
  });

  it("shifts every member by the group offset, leaving the hitbox anchored", () => {
    const display = Display(Block.STONE, { translation: [0, 0.5, 0] })
      .add(Block.STONE, { translation: [0, 2, 0] })
      .named("rig")
      .offset([0, -1.5, 0])
      .hitbox(1, 1);
    const out = renderValue(display.toNbt(), v26_2);
    expect(out).toContain("translation:[0.0f,-1.0f,0.0f]"); // root: 0.5 - 1.5
    expect(out).toContain("translation:[0.0f,0.5f,0.0f]"); // child: 2 - 1.5
    expect(out).toContain("width:1.0f,height:1.0f");
  });

  it("carries interpolation defaults onto every display member", () => {
    const display = Display(Block.STONE).interpolation(4).teleportDuration(6);
    expect(renderValue(display.toNbt(), v26_2)).toContain(
      "interpolation_duration:4,teleport_duration:6",
    );
  });

  it("Display.kill: one typed scan for the root, members killed as its passengers", () => {
    const dp = new Datapack("test", v1_21_4);
    dp.public("f").build((asCaller) => Display(Block.STONE).named("cog").kill(asCaller));
    dp.report();
    expect(dp.files.get("f")).toBe(
      "execute as @e[tag=cog_0,type=minecraft:block_display] run function test:zzzprivate/f/exec_0",
    );
    expect(dp.files.get("zzzprivate/f/exec_0")).toBe(
      "execute on passengers run kill @s\nkill @s",
    );
  });
});

describe("fields that moved to every entity", () => {
  it("keeps a marker's data on both sides of 1.21.5", () => {
    const marker = Marker({ data: { name: "x" } });
    expect(renderValue(marker, v1_21_4)).toBe('{data:{name:"x"}}');
    expect(renderValue(marker, v26_2)).toBe('{data:{name:"x"}}');
  });
});
