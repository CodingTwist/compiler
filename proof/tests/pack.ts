// The pack both modes run against: helix/spool code under test, nothing test-specific.
//
// Tests call these functions by name and read the result off the running game.
import {
  Barrel,
  Block,
  ContextInt as i,
  Enchantment,
  Item,
  ItemModifier,
  LootFunction,
  Nbt,
  Pos,
  Datapack,
  Display,
  EntityType,
  Husk,
  Range,
  ScoreTarget,
  Selector,
  math,
  quat,
  v26_3,
} from "helix";
import { installKit } from "spool";
import { gui } from "spool/plugins/gui";
import { defineMob } from "spool/plugins/mob";
import { raycast } from "spool/plugins/raycast";
import { DatapackFactory, defineModule } from "twine";
import { AMMO } from "../../../compiler_projects/lab/src/modules/crossbow/ammo";
import { magazine } from "../../../compiler_projects/lab/src/modules/crossbow/magazine";
import { crossbowLooks } from "../../../compiler_projects/lab/src/modules/crossbow/looks";
import { registerMods } from "../../../compiler_projects/lab/src/modules/crossbow/mods";
import { scope } from "../../../compiler_projects/lab/src/modules/crossbow/scope";

installKit([raycast, gui]);

export const dp = new Datapack("proof", v26_3);

export const objective = "proof.sb";
const obj = dp.objective(objective);
const s = (name: string) => obj.score(ScoreTarget(name));

/** A minimal spool mob, so tests can summon one and watch it behave. */
export const golem = defineMob(Husk({}), Display(Block.STONE))
  .gesture("nod", { members: [0], pivot: [0, 0, 0], rotate: quat("x", 20) })
  .build("golem");
golem.register(dp);

dp.createFunction("tick", "tick").build((ctx) => golem.tick(ctx));
dp.public("wake").build((ctx) => ctx.call(golem.wake));

dp.public("compute_float32").build(() => {
  math`${s("#a")} * 1.5`.into(s("#out"));
});

dp.public("compute_overflow").build((ctx) => {
  ctx
    .execute()
    .storeResultScore(s("#out"))
    .run((c) => c.compute().defaultInteger(i.mul(i.score(s("#big")), i.score(s("#big")))));
});

// A score read twice, so the build writes it as a registered provider and the line names it.
dp.public("compute_interned").build(() => {
  math`${s("#r")} * ${s("#r")} * 0.5 + ${s("#q")}`.into(s("#out"));
});

// Chains of known cost, to check where the game stops one against helix's Sim.
const n = s("#n");
const add5 = dp.createFunction("chain/add5").build(() => {
  for (let k = 0; k < 5; k++) n.add(1);
});
dp.public("chain/plain").build(() => {
  for (let k = 0; k < 20; k++) n.add(1);
});
dp.public("chain/guarded").build((ctx) => {
  for (let k = 0; k < 20; k++) ctx.execute().ifScoreMatches(n, Range.atLeast(0)).run(() => n.add(1));
});
dp.public("chain/nested").build((ctx) => {
  for (let k = 0; k < 5; k++) ctx.call(add5);
});
const forked = Selector.allEntities().type(EntityType.MARKER).tag("proof.fork");
dp.public("chain/forked").build((ctx) => {
  for (let k = 0; k < 5; k++) ctx.execute().as(forked).run(() => n.add(1));
});

/** A spool GUI: a crossbow socket, a mod socket, an output and a button. */
const here = Pos.here();
const multishot = dp.itemModifier("gui_multishot", new ItemModifier().apply(LootFunction.setEnchantments([[Enchantment.MULTISHOT, 1]])));
export const modItem = Item("minecraft:iron_nugget").customData({ mod: "split" });
const multishotCrossbow = Item("minecraft:crossbow").subPredicate("enchantments", [{ enchantments: "minecraft:multishot" }]);
const bench = dp.gui("bench", {
  title: "Bench",
  filler: Item("minecraft:gray_stained_glass_pane").hideTooltip(),
  slots: {
    base: { at: 11, accepts: Item("minecraft:crossbow") },
    mod: { at: 2, accepts: modItem },
    out: { at: 15, output: true },
    // Marks the click with a block under the barrel, which the test reads back.
    ping: { at: 24, button: Item("minecraft:barrier"), onClick: (ctx) => void ctx.setblock(Pos.rel(0, -1, 0), Block.GOLD_BLOCK) },
  },
  preview: (ctx, s, host) => {
    host.copy(ctx, s.out, s.base);
    host.ifItems(ctx.execute(), s.mod, modItem).run((b) => host.modify(b, s.out, multishot));
    // Marks whoever has it open, which the test reads back.
    host.viewers(ctx, (v) => v.tag().add(Selector.self(), "gui.viewing"));
  },
});
dp.public("gui/place").build((ctx) => bench.place(ctx));
// What the empty placer leaves: a barrel whose only data is the item's custom data.
dp.public("gui/place_empty").build(
  (ctx) => void ctx.setblock(Pos.here(), Block("minecraft:barrel").data(Barrel({ components: Nbt({ "minecraft:custom_data": { gui: "bench" } }) }))),
);
dp.public("gui/break").build((ctx) => void ctx.setblock(Pos.here(), Block.AIR).destroy());
const unmultishot = dp.itemModifier("gui_unmultishot", new ItemModifier().apply(LootFunction.setEnchantments([[Enchantment.MULTISHOT, 0]])));
// The lab crossbow's magazine: arrow sockets at 6-8 and a pick button at 16.
const mag = magazine(dp, multishotCrossbow);
// The lab crossbow's Scope: a loaded scoped crossbow becomes a spyglass while sneaking.
const mods = registerMods(dp);
dp.createFunction("scope_tick", "tick").build(scope(dp, mods.get("scope"), mag, crossbowLooks(dp, mods)));
dp.public("gui/give_fire").build((ctx) => ctx.playerGive(Selector.nearest(), AMMO[1].item, 4));
// An unloaded crossbow in the off hand opens the bench on itself: multishot shows as the mod.
bench.carry(Item("minecraft:crossbow").chargedProjectiles(), {
  slot: "offhand",
  edit: {
    show: "base",
    slots: mag.slots,
    load: (ctx, host, held) => {
      ctx.execute().ifItems(held.who, held.slot, multishotCrossbow).run((b) => host.set(b, bench.slots.mod, modItem));
      mag.load(ctx, host, held);
    },
    save: (ctx, host, held) => {
      mag.save(ctx, host, held);
      host.ifItems(ctx.execute().unlessItems(held.who, held.slot, multishotCrossbow), bench.slots.mod, modItem)
        .run((b) => b.item().modifyEntity(held.who, held.slot, multishot));
      host.unlessItems(ctx.execute().ifItems(held.who, held.slot, multishotCrossbow), bench.slots.mod, modItem)
        .run((b) => b.item().modifyEntity(held.who, held.slot, unmultishot));
    },
  },
});
dp.public("gui/give_mod").build((ctx) => ctx.playerGive(Selector.self(), modItem));
// A sub-predicate in `execute if items`: marks the block below when slot 11 holds a multishot crossbow.
dp.public("gui/mark_multishot").build((ctx) =>
  ctx.execute().ifItemsBlock(here, "container.11", multishotCrossbow).run((b) => void b.setblock(Pos.rel(0, -1, 0), Block.GOLD_BLOCK)),
);

/** A twine module that counts its own ticks, so tests can switch it off and on in game. */
export const counter = defineModule(
  { name: "counter" },
  { onTick: () => s("#ticked").add(1) },
);
DatapackFactory.mount(dp, defineModule({ name: "app", imports: [counter] }, {}));
