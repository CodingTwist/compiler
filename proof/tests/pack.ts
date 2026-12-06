// The pack both modes run against: helix/spool code under test, nothing test-specific.
//
// Tests call these functions by name and read the result off the running game.
import {
  Barrel,
  Block,
  ContextInt as i,
  Enchantment,
  Item,
  and,
  ItemModifier,
  LootFunction,
  Nbt,
  Pos,
  Predicate,
  ValueEffect,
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
  Byte,
  Id,
  ItemData,
  ItemUseAnimation,
  Objective,
  Slot,
  SoundEvent,
  type StoredStack,
  type FunctionContext,
} from "@helix-mc/helix";
import { installKit } from "@helix-mc/spool";
import { gui } from "@helix-mc/spool/plugins/gui";
import { defineMods, modBench } from "@helix-mc/spool/plugins/mods";
import { defineMob } from "@helix-mc/spool/plugins/mob";
import { raycast } from "@helix-mc/spool/plugins/raycast";
import { DatapackFactory, defineModule, type ModuleRef } from "@helix-mc/twine";
import { AMMO } from "../../../compiler_projects/lab/src/modules/crossbow/ammo";
import { magazine } from "../../../compiler_projects/lab/src/modules/crossbow/magazine";
import { crossbowLooks } from "../../../compiler_projects/lab/src/modules/crossbow/looks";
import { scope } from "../../../compiler_projects/lab/src/modules/crossbow/scope";
import { FAST } from "../../../compiler_projects/lab/src/modules/crossbow/state";
import { everyComponent, everyLootSchema } from "./schemas";
import { everyTrigger } from "./triggers";

installKit([raycast, gui]);

export const dp = new Datapack("proof", v26_3);

export const objective = "proof.sb";

export const triggerAdvancements = everyTrigger(dp);
export const lootSchemas = everyLootSchema(dp);
export const components = everyComponent(dp);
const obj = dp.objective(objective);
const scoreOf = (name: string) => obj.score(ScoreTarget(name));

/** A minimal spool mob, so tests can summon one and watch it behave. */
export const golem = defineMob(Husk({}), Display(Block.STONE))
  .gesture("nod", { members: [0], pivot: [0, 0, 0], rotate: quat("x", 20) })
  .build("golem");
golem.register(dp);

dp.createFunction("tick", "tick").build((asServer) => golem.tick(asServer));
dp.public("wake").build((asCaller) => golem.wake.run());

dp.public("compute_float32").build(() => {
  math`${scoreOf("#a")} * 1.5`.into(scoreOf("#out"));
});

dp.public("compute_overflow").build((asCaller) => {
  asCaller
    .execute()
    .storeResultScore(scoreOf("#out"))
    .run((asCallerStoring) =>
      asCallerStoring.compute().defaultInteger(i.mul(i.score(scoreOf("#big")), i.score(scoreOf("#big")))),
    );
});

// A score read twice, so the build writes it as a registered provider and the line names it.
dp.public("compute_interned").build(() => {
  math`${scoreOf("#r")} * ${scoreOf("#r")} * 0.5 + ${scoreOf("#q")}`.into(scoreOf("#out"));
});

// Chains of known cost, to check where the game stops one against helix's Sim.
const tally = scoreOf("#n");
const add5 = dp.createFunction("chain/add5").build(() => {
  for (let step = 0; step < 5; step++) tally.add(1);
});
dp.public("chain/plain").build(() => {
  for (let step = 0; step < 20; step++) tally.add(1);
});
dp.public("chain/guarded").build((asCaller) => {
  for (let step = 0; step < 20; step++)
    asCaller
      .execute()
      .ifScoreMatches(tally, Range.atLeast(0))
      .run(() => tally.add(1));
});
dp.public("chain/nested").build((asCaller) => {
  for (let step = 0; step < 5; step++) add5.run();
});
const forked = Selector.allEntities().type(EntityType.MARKER).tag("proof.fork");
dp.public("chain/forked").build((asCaller) => {
  for (let step = 0; step < 5; step++)
    asCaller
      .execute()
      .as(forked)
      .run(() => tally.add(1));
});

/** A spool GUI: a crossbow socket, a mod socket, an output and a button. */
const here = Pos.here();
const multishot = dp.itemModifier(
  "gui_multishot",
  new ItemModifier().apply(
    LootFunction.setEnchantments([[Enchantment.MULTISHOT, 1]]),
  ),
);
export const modItem = Item.IRON_NUGGET.customData({ mod: "split" });
const multishotCrossbow = Item.CROSSBOW.subPredicate("enchantments", [
  { enchantments: "minecraft:multishot" },
]);
const bench = dp.gui("bench", {
  title: "Bench",
  filler: Item.GRAY_STAINED_GLASS_PANE.hideTooltip(),
  slots: {
    base: { at: 11, accepts: Item.CROSSBOW },
    mod: { at: 2, accepts: modItem },
    out: { at: 15, output: true },
    // Marks the click with a block under the barrel, which the test reads back.
    ping: {
      at: 24,
      button: Item.BARRIER,
      onClick: (asCaller) => void asCaller.setblock(Pos.rel(0, -1, 0), Block.GOLD_BLOCK),
    },
  },
  preview: (asCaller, slots, host) => {
    host.slot(slots.out).replace(host.slot(slots.base));
    asCaller.if(host.slot(slots.mod).has(modItem), () =>
      host.slot(slots.out).modify(multishot),
    );
    // Marks whoever has it open, which the test reads back.
    host.viewers(asCaller, (asViewer) => Selector.self().tags.add("gui.viewing"));
  },
});
dp.public("gui/place").build((asCaller) => bench.place(asCaller));
// What the empty placer leaves: a barrel whose only data is the item's custom data.
dp.public("gui/place_empty").build(
  (asCaller) =>
    void asCaller.setblock(
      Pos.here(),
      Block("minecraft:barrel").data(
        Barrel({
          components: Nbt({ "minecraft:custom_data": { gui: "bench" } }),
        }),
      ),
    ),
);
dp.public("gui/break").build(
  (asCaller) => void asCaller.setblock(Pos.here(), Block.AIR).destroy(),
);
const unmultishot = dp.itemModifier(
  "gui_unmultishot",
  new ItemModifier().apply(
    LootFunction.setEnchantments([[Enchantment.MULTISHOT, 0]]),
  ),
);
/** The lab crossbow's parts on the bench. Built while twine mounts, since its arrows are twine items. */
function crossbow(): void {
  // The lab crossbow's magazine: arrow sockets at 6-8 and a pick button at 16. Nothing here saves arrows.
  const mag = magazine(dp, {
    multishot: multishotCrossbow,
    saver: Item.CROSSBOW.customData({ proof_never: true }),
  });
  // The lab crossbow's Scope: a loaded scoped crossbow becomes a spyglass while sneaking. Enchantment `proof:mod_scope`.
  const mods = defineMods(dp, {
    base: Item.CROSSBOW,
    sockets: { sight: 2 },
    mods: [
      {
        id: "scope",
        socket: "sight",
        look: "minecraft:spyglass",
        name: "Scope",
        lore: "Sneak, hold right-click to scope, let go to fire",
        effects: {
          damage: [
            {
              effect: ValueEffect.add(2),
              requirements: Predicate.entity(
                { type: "#minecraft:arrows", entityTags: { allOf: [FAST] } },
                "direct_attacker",
              ),
            },
          ],
        },
      },
    ],
  });
  dp.createFunction("scope_tick", "tick").build(
    scope(dp, mods.get("scope"), mag, crossbowLooks(dp, mods)),
  );
  dp.public("gui/give_fire").build((asCaller) =>
    Selector.nearest().inventory.give(AMMO[1].item, 4),
  );
  // An unloaded crossbow in the off hand opens the bench on itself: multishot shows as the mod.
  bench.carry(Item.CROSSBOW.chargedProjectiles(), {
    slot: "offhand",
    edit: {
      show: "base",
      slots: mag.slots,
      load: (asCaller, host, held) => {
        asCaller.if(held.who.slot(held.slot).has(multishotCrossbow), () =>
          host.slot(bench.slots.mod).replace(modItem),
        );
        mag.load(asCaller, host, held);
      },
      save: (asCaller, host, held) => {
        mag.save(asCaller, host, held);
        const item = held.who.slot(held.slot);
        const mod = host.slot(bench.slots.mod);
        asCaller.if(and(item.lacks(multishotCrossbow), mod.has(modItem)), () =>
          item.modify(multishot),
        );
        asCaller.if(and(item.has(multishotCrossbow), mod.lacks(modItem)), () =>
          item.modify(unmultishot),
        );
      },
    },
  });
}
/**
 * A mod bench that edits the iron boots its opener wears, so they needn't come off. One mod,
 * Spring (enchantment `proof:worn_spring`), in socket 2; base 11, output 15, strip 24.
 */
const wornMods = defineMods(dp, {
  base: Item.IRON_BOOTS,
  sockets: { spring: 2 },
  prefix: "worn",
  mods: [
    { id: "spring", socket: "spring", look: "minecraft:slime_ball", name: "Spring", lore: "Test mod" },
  ],
});
const wornBench = modBench(dp, wornMods, {
  name: "worn_bench",
  title: "Worn Bench",
  filler: Item.BROWN_STAINED_GLASS_PANE.hideTooltip(),
  base: 11,
  out: 15,
  strip: 24,
  worn: Slot.FEET,
});
dp.public("gui/place_worn").build((asCaller) => wornBench.place(asCaller));
dp.public("gui/give_mod").build((asCaller) =>
  Selector.self().inventory.give(modItem),
);
// A sub-predicate in `execute if items`: marks the block below when slot 11 holds a multishot crossbow.
dp.public("gui/mark_multishot").build((asCaller) =>
  asCaller
    .execute()
    .ifItemsBlock(here, "container.11", multishotCrossbow)
    .run((asCallerIf) => void asCallerIf.setblock(Pos.rel(0, -1, 0), Block.GOLD_BLOCK)),
);

/**
 * A spool edit barrel: a stick at 10 is edited in place, its nuggets sit in 3 and 4. Socket 3
 * opens when the stick's `slots` is at least 1, socket 4 at 2. The stick is consumable, as a
 * right-click wand is.
 */
const EditStick = ItemData<{ slots?: number; cores?: StoredStack[] }>(
  Item.STICK,
);
const editSlots = new Objective("proof.edit_slots");
dp.createFunction("edit_init", "load").build(() => editSlots.init());
const editStick = (cores: number[]) =>
  Item.STICK.maxStackSize(1)
    .consumable({
      consumeSeconds: 1e6,
      animation: ItemUseAnimation.NONE,
      sound: SoundEvent.INTENTIONALLY_EMPTY,
      hasConsumeParticles: false,
    })
    .customData({
      slots: 1,
      cores: cores.map((slot) => ({
        Slot: Byte(slot),
        id: "minecraft:iron_nugget",
        count: 1,
      })),
    });
const opens = (count: number) =>
  editSlots.score(Selector.self()).matches(Range.atLeast(count));
const editor = dp.gui("editor", {
  title: "Editor",
  filler: Item.LIGHT_GRAY_STAINED_GLASS_PANE.hideTooltip(),
  locked: Item.BARRIER,
  slots: {
    stick: { at: 10, accepts: Item.STICK, single: true },
    a: { at: 3, accepts: Item.IRON_NUGGET, single: true, open: opens(1) },
    b: { at: 4, accepts: Item.IRON_NUGGET, single: true, open: opens(2) },
  },
  edit: {
    show: "stick",
    load: (asCaller) =>
      EditStick.in(here, Slot.container(10)).view((data) => {
        editSlots.score(Selector.self()).assign(data.slots.get());
        asCaller.block(here).items().append(data.cores);
      }),
    save: (asCaller) =>
      EditStick.in(here, Slot.container(10)).edit(
        (data) =>
          void data.cores
            .clear()
            .append(
              asCaller.block(here).items().where({ id: "minecraft:iron_nugget" }),
            ),
      ),
    unload: (_ctx, held) =>
      EditStick.in(held.who, held.slot).write((data) => void data.cores.clear()),
    onLeave: () => void editSlots.score(Selector.self()).set(0),
  },
});
// Placed, then opened: the open state only comes from a player, so the block is set again with it.
dp.public("gui/edit_place").build((asCaller) => {
  editor.place(asCaller);
  const keep = asCaller.storage(Id("proof:edit")).fields<{ items: StoredStack[] }>();
  keep.items.set(here.data.items());
  asCaller.setblock(here, Block("minecraft:barrel").state({ open: "true" }));
  here.data.items().set(keep.items);
  dp.functionRef("zzzplugin/gui/hit")!.run();
});
dp.public("gui/edit_put").build(
  () => void here.slot(Slot.container(10)).replace(editStick([3])),
);

/** A twine module that counts its own ticks, so tests can switch it off and on in game. */
export const counter = defineModule(
  { name: "counter" },
  { onTick: () => scoreOf("#ticked").add(1) },
);
// Every arrow but the first (vanilla's) is a twine item, so a module; the parts register on the root pack.
const crossbowModule = defineModule(
  {
    name: "crossbow",
    imports: AMMO.slice(1).map((ammo) => ammo.constructor as ModuleRef),
  },
  { register: () => crossbow() },
);
DatapackFactory.mount(
  dp,
  defineModule({ name: "app", imports: [counter, crossbowModule] }, {}),
);

/** A custom item matched by its id, on a base vanilla can't smelt. */
export const scrap = Item.RECOVERY_COMPASS.model("minecraft:ancient_debris")
  .itemName("Scrap")
  .customData({ smithed: { id: "proof:scrap" } })
  .matchByData();
const furnaceWith = (input: Item) => (asCaller: FunctionContext) => {
  asCaller.setblock(here, Block("minecraft:air"));
  asCaller.setblock(here, Block("minecraft:furnace"));
  here.slot(Slot.container(0)).replace(input);
  here.slot(Slot.container(1)).replace(Item.COAL);
};
// Renamed, to check the match ignores everything but the id.
dp.public("scrap/smelt").build(furnaceWith(scrap.copy().named("Junk")));
dp.public("scrap/smelt_debris").build(furnaceWith(Item.ANCIENT_DEBRIS));
dp.public("scrap/check").build((asCaller) => {
  scoreOf("#scrap").set(0);
  scoreOf("#smelted").set(0);
  asCaller.if(
    here.slot(Slot.container(0)).has(scrap),
    () => void scoreOf("#scrap").set(1),
  );
  asCaller.if(
    here.slot(Slot.container(2)).has(Item.NETHERITE_SCRAP),
    () => void scoreOf("#smelted").set(1),
  );
});
