// Game tests for the spool GUI (`dp.gui`) in `tests/pack.ts`: a mock player opens the barrel and
// clicks through its menu, and each test reads the barrel, the cursor and the world back.
//
//   $ proof test gui
package proof;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.Registries;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.Identifier;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.Container;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityTypes;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.inventory.ContainerInput;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.component.ChargedProjectiles;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.item.enchantment.Enchantments;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.entity.BarrelBlockEntity;
import net.minecraft.world.phys.Vec3;

public final class GuiTests {
  private GuiTests() {}

  /** The barrel sits at eye height of a player standing two blocks north of it. */
  private static final BlockPos BARREL = new BlockPos(4, 3, 5);

  private static final int BASE = 11, MOD = 2, OUT = 15, PING = 24, FILLER = 0;

  @Test(maxTicks = 40)
  static void fillerCannotBeTaken(GameTestHelper h) {
    ServerPlayer p = open(h);
    steps(
        h,
        () -> click(p, FILLER),
        () -> {
          h.assertTrue(slot(h, FILLER).getItem() == Items.STAINED_GLASS_PANE.gray(), "the filler wasn't put back");
          h.assertTrue(p.containerMenu.getCarried().isEmpty(), "the player still holds a filler");
        });
  }

  @Test(maxTicks = 40)
  static void wrongItemIsPushedOut(GameTestHelper h) {
    ServerPlayer p = open(h);
    steps(
        h,
        () -> put(p, BASE, new ItemStack(Items.STONE)),
        () -> {
          h.assertTrue(slot(h, BASE).isEmpty(), "the stone stayed in the crossbow socket");
          h.assertTrue(dropped(h, Items.STONE), "the stone wasn't dropped");
        });
  }

  @Test(maxTicks = 60)
  static void takingTheResultUsesTheInputs(GameTestHelper h) {
    ServerPlayer p = open(h);
    steps(
        h,
        () -> {
          put(p, BASE, new ItemStack(Items.CROSSBOW));
          put(p, MOD, modItem());
        },
        () -> {
          h.assertTrue(slot(h, OUT).getItem() == Items.CROSSBOW, "no result in the output slot");
          h.assertTrue(slot(h, OUT).isEnchanted(), "the result doesn't have the mod");
          click(p, OUT);
        },
        () -> {
          h.assertTrue(p.containerMenu.getCarried().isEnchanted(), "the player didn't get the modded crossbow");
          h.assertTrue(slot(h, BASE).isEmpty(), "the crossbow wasn't used up");
          h.assertTrue(slot(h, MOD).isEmpty(), "the mod wasn't used up");
          h.assertTrue(slot(h, OUT).isEmpty(), "the output wasn't cleared");
        });
  }

  @Test(maxTicks = 40)
  static void shiftClickLandsInTheRightSocket(GameTestHelper h) {
    ServerPlayer p = open(h);
    steps(
        h,
        () -> {
          p.getInventory().setItem(0, new ItemStack(Items.CROSSBOW));
          // Menu slot 54 is hotbar slot 0, after the barrel's 27 and the inventory's 27.
          p.containerMenu.clicked(54, 0, ContainerInput.QUICK_MOVE, p);
          h.assertTrue(slot(h, MOD).getItem() == Items.CROSSBOW, "shift-click didn't fill the first empty slot");
        },
        () -> {
          h.assertTrue(slot(h, BASE).getItem() == Items.CROSSBOW, "the crossbow wasn't moved to its socket");
          h.assertTrue(slot(h, MOD).isEmpty(), "the crossbow stayed in the mod socket");
        });
  }

  @Test(maxTicks = 60)
  static void swappingIntoTheOutputGivesItBack(GameTestHelper h) {
    ServerPlayer p = open(h);
    steps(
        h,
        () -> put(p, BASE, new ItemStack(Items.CROSSBOW)),
        () -> put(p, OUT, new ItemStack(Items.STONE)),
        () -> {
          h.assertTrue(p.containerMenu.getCarried().getItem() == Items.CROSSBOW, "the swap didn't hand over the result");
          h.assertTrue(slot(h, BASE).isEmpty(), "the swap didn't use up the crossbow");
          h.assertTrue(slot(h, OUT).isEmpty(), "the swapped-in stone stayed in the output");
          h.assertTrue(dropped(h, Items.STONE), "the swapped-in stone wasn't given back");
        });
  }

  @Test(maxTicks = 40)
  static void buttonRunsAndStays(GameTestHelper h) {
    ServerPlayer p = open(h);
    steps(
        h,
        () -> click(p, PING),
        () -> {
          h.assertTrue(h.getBlockState(BARREL.below()).is(Blocks.GOLD_BLOCK), "the button's onClick didn't run");
          h.assertTrue(slot(h, PING).getItem() == Items.BARRIER, "the button wasn't put back");
          h.assertTrue(p.containerMenu.getCarried().isEmpty(), "the player still holds the button");
        });
  }

  @Test(maxTicks = 60)
  static void closingRemovesTheMarker(GameTestHelper h) {
    ServerPlayer p = open(h);
    steps(
        h,
        () -> h.assertTrue(marker(h) != null, "opening the barrel made no marker"),
        p::closeContainer,
        () -> h.assertTrue(marker(h) == null, "the marker outlived the open menu"));
  }

  @Test(maxTicks = 20)
  static void enchantmentSubPredicateMatches(GameTestHelper h) {
    run(h, "proof:gui/place", BARREL);
    var multishot =
        h.getLevel().registryAccess().lookupOrThrow(Registries.ENCHANTMENT).getOrThrow(Enchantments.MULTISHOT);
    ItemStack fitted = new ItemStack(Items.CROSSBOW);
    fitted.enchant(multishot, 1);
    BarrelBlockEntity barrel = h.getBlockEntity(BARREL, BarrelBlockEntity.class);

    barrel.setItem(BASE, new ItemStack(Items.CROSSBOW));
    run(h, "proof:gui/mark_multishot", BARREL);
    h.assertFalse(h.getBlockState(BARREL.below()).is(Blocks.GOLD_BLOCK), "a plain crossbow matched");
    barrel.setItem(BASE, fitted);
    run(h, "proof:gui/mark_multishot", BARREL);
    h.assertTrue(h.getBlockState(BARREL.below()).is(Blocks.GOLD_BLOCK), "the multishot crossbow didn't match");
    h.succeed();
  }

  /**
   * One test for the whole cart: mock players all share one name, so two at once would share
   * one owner score.
   */
  @Test(maxTicks = 80)
  static void offhandCartEditsTheCrossbowInPlace(GameTestHelper h) {
    ServerPlayer p = standing(h);
    ItemStack loaded = new ItemStack(Items.CROSSBOW);
    loaded.set(DataComponents.CHARGED_PROJECTILES, ChargedProjectiles.ofNonEmpty(List.of(new ItemStack(Items.ARROW))));
    Entity[] cart = new Entity[1];
    steps(
        h,
        () -> p.setItemSlot(EquipmentSlot.OFFHAND, loaded),
        () -> {
          h.assertTrue(cart(h) == null, "a loaded crossbow made a cart");
          p.setItemSlot(EquipmentSlot.OFFHAND, ItemStack.EMPTY);
          p.getInventory().setItem(0, new ItemStack(Items.CROSSBOW));
        },
        () -> {
          h.assertTrue(cart(h) == null, "a crossbow in the main hand made a cart");
          p.getInventory().setItem(0, ItemStack.EMPTY);
          p.setItemSlot(EquipmentSlot.OFFHAND, multishot(h));
        },
        () -> {
          cart[0] = cart(h);
          h.assertTrue(cart[0] != null, "an offhand crossbow made no cart");
          h.assertTrue(cart[0].getBoundingBox().contains(p.getEyePosition()), "the cart isn't around the player's eyes");
          Container c = (Container) cart[0];
          h.assertTrue(c.getItem(BASE).isEnchanted(), "the held crossbow isn't shown in the middle");
          h.assertTrue(ItemStack.isSameItemSameComponents(c.getItem(MOD), modItem()), "the crossbow's mod isn't in its socket");
          h.assertTrue(c.getItem(OUT).getItem() == Items.STAINED_GLASS_PANE.gray(), "the output isn't filler");
          p.interactOn(cart[0], InteractionHand.MAIN_HAND, Vec3.ZERO);
          h.assertTrue(
              p.containerMenu instanceof ChestMenu m && m.getContainer() == cart[0], "right-clicking didn't open the cart");
          click(p, MOD);
        },
        () -> {
          h.assertFalse(p.getOffhandItem().isEnchanted(), "taking the mod out left it on the crossbow");
          h.assertFalse(((Container) cart[0]).getItem(BASE).isEnchanted(), "the shown crossbow kept the mod");
          click(p, MOD);
        },
        () -> {
          h.assertTrue(p.getOffhandItem().isEnchanted(), "putting the mod back didn't fit it");
          click(p, BASE);
        },
        () -> {
          h.assertTrue(p.containerMenu.getCarried().isEmpty(), "the player kept a copy of the shown crossbow");
          h.assertTrue(((Container) cart[0]).getItem(BASE).isEnchanted(), "the shown crossbow wasn't put back");
          h.assertTrue(p.getOffhandItem().isEnchanted(), "taking the shown copy touched the real crossbow");
          p.getInventory().setItem(0, p.getOffhandItem());
          p.setItemSlot(EquipmentSlot.OFFHAND, ItemStack.EMPTY);
        },
        // The mod lives on the crossbow now, so the cart drops nothing as it goes.
        () -> {
          h.assertTrue(cart(h) == null, "the cart outlived the swap");
          h.assertTrue(p.getInventory().getItem(0).isEnchanted(), "the crossbow lost its mod");
          h.assertFalse(dropped(h, Items.IRON_NUGGET), "the fitted mod was dropped too");
          h.assertFalse(dropped(h, Items.CROSSBOW), "a crossbow was dropped");
          h.assertFalse(dropped(h, Items.STAINED_GLASS_PANE.gray()), "the cart dropped its filler");
          h.assertFalse(dropped(h, Items.CHEST_MINECART), "the cart dropped itself");
        });
  }

  /** An unloaded crossbow with multishot. */
  private static ItemStack multishot(GameTestHelper h) {
    ItemStack stack = new ItemStack(Items.CROSSBOW);
    stack.enchant(h.getLevel().registryAccess().lookupOrThrow(Registries.ENCHANTMENT).getOrThrow(Enchantments.MULTISHOT), 1);
    return stack;
  }

  /** Stands a mock player on a floor, selecting hotbar slot 0. */
  private static ServerPlayer standing(GameTestHelper h) {
    for (int x = 0; x < 9; x++) for (int z = 0; z < 9; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
    ServerPlayer p = h.makeMockServerPlayerInLevel();
    p.snapTo(h.absoluteVec(new Vec3(4.5, 2, 4.5)), 0, 0);
    p.getInventory().setSelectedSlot(0);
    return p;
  }

  private static Entity cart(GameTestHelper h) {
    for (Entity e : inArea(h))
      if (e.getType() == EntityTypes.CHEST_MINECART && e.entityTags().contains("gui.bench.cart")) return e;
    return null;
  }

  /** Places the GUI barrel, stands a mock player facing it and opens it. */
  private static ServerPlayer open(GameTestHelper h) {
    for (int x = 0; x < 9; x++) for (int z = 0; z < 9; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
    run(h, "proof:gui/place", BARREL);
    ServerPlayer p = h.makeMockServerPlayerInLevel();
    // Yaw 0 faces south (+z), straight at the barrel.
    p.snapTo(h.absoluteVec(new Vec3(4.5, 2, 3.5)), 0, 0);
    h.useBlock(BARREL, p);
    return p;
  }

  /** Runs each step 3 ticks after the last, starting 3 ticks in, then passes. */
  private static void steps(GameTestHelper h, Runnable... steps) {
    for (int i = 0; i < steps.length; i++) {
      Runnable step = steps[i];
      boolean last = i == steps.length - 1;
      h.runAtTickTime(
          3 * (i + 1),
          () -> {
            step.run();
            if (last) h.succeed();
          });
    }
  }

  private static void click(ServerPlayer p, int slot) {
    p.containerMenu.clicked(slot, 0, ContainerInput.PICKUP, p);
  }

  /** Puts `stack` into `slot` the way a player would: on the cursor, then a click. */
  private static void put(ServerPlayer p, int slot, ItemStack stack) {
    p.containerMenu.setCarried(stack);
    click(p, slot);
  }

  private static ItemStack slot(GameTestHelper h, int n) {
    return h.getBlockEntity(BARREL, BarrelBlockEntity.class).getItem(n);
  }

  /** The mod item `tests/pack.ts` defines: an iron nugget with `custom_data={mod:"split"}`. */
  private static ItemStack modItem() {
    ItemStack stack = new ItemStack(Items.IRON_NUGGET);
    CompoundTag tag = new CompoundTag();
    tag.putString("mod", "split");
    stack.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
    return stack;
  }

  private static boolean dropped(GameTestHelper h, Item item) {
    for (Entity e : inArea(h)) if (e instanceof ItemEntity ie && ie.getItem().getItem() == item) return true;
    return false;
  }

  private static Entity marker(GameTestHelper h) {
    for (Entity e : inArea(h))
      if (e.getType() == EntityTypes.MARKER && e.entityTags().contains("gui.bench")) return e;
    return null;
  }

  private static List<Entity> inArea(GameTestHelper h) {
    List<Entity> out = new ArrayList<>();
    for (Entity e : h.getLevel().getAllEntities())
      if (!e.isRemoved() && h.getBounds().contains(e.position())) out.add(e);
    return out;
  }

  private static void run(GameTestHelper h, String id, BlockPos at) {
    var server = h.getLevel().getServer();
    var fn =
        server
            .getFunctions()
            .get(Identifier.parse(id))
            .orElseThrow(() -> h.assertionException("the pack has no " + id));
    Vec3 pos = h.absoluteVec(new Vec3(at.getX(), at.getY(), at.getZ()));
    server.getFunctions().execute(fn, server.createCommandSourceStack().withPosition(pos));
  }
}
