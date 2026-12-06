// Game tests for a spool mod bench with `worn` (`gui/place_worn` in `tests/pack.ts`): a mock player
// wearing modded iron boots opens it, and the bench edits the boots on their feet.
//
//   $ proof test worn
package proof;

import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.Registries;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.inventory.ContainerInput;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.entity.BarrelBlockEntity;
import net.minecraft.world.phys.Vec3;

public final class WornBenchTests {
  private WornBenchTests() {}

  private static final BlockPos BARREL = new BlockPos(4, 3, 5);
  private static final int BASE = 11, SPRING = 2, OUT = 15;

  @Test(maxTicks = 60)
  static void showsTheWornBootsAndTheirMod(GameTestHelper h) {
    ServerPlayer p = open(h, true);
    steps(
        h,
        () -> {
          h.assertTrue(slot(h, BASE).getItem() == Items.IRON_BOOTS, "the worn boots aren't shown");
          h.assertTrue(slot(h, SPRING).getItem() == Items.RECOVERY_COMPASS, "the boots' mod isn't in its socket");
          h.assertTrue(slot(h, OUT).isEmpty(), "the bench offered a result for worn boots");
          h.assertTrue(hasSpring(h, feet(p)), "opening the bench changed the boots");
        });
  }

  @Test(maxTicks = 60)
  static void socketChangesEditTheWornBoots(GameTestHelper h) {
    ServerPlayer p = open(h, true);
    steps(
        h,
        () -> click(p, SPRING),
        () -> {
          h.assertFalse(hasSpring(h, feet(p)), "taking the mod out left it on the boots");
          h.assertTrue(p.containerMenu.getCarried().getItem() == Items.RECOVERY_COMPASS, "the player didn't get the mod");
          click(p, SPRING);
        },
        () -> {
          h.assertTrue(hasSpring(h, feet(p)), "putting the mod back didn't fit it");
          h.assertTrue(p.containerMenu.getCarried().isEmpty(), "the mod stayed on the cursor");
        });
  }

  @Test(maxTicks = 60)
  static void takingTheShownCopyGivesNothing(GameTestHelper h) {
    ServerPlayer p = open(h, true);
    steps(
        h,
        () -> click(p, BASE),
        () -> {
          h.assertTrue(p.containerMenu.getCarried().isEmpty(), "the player kept a copy of their boots");
          h.assertTrue(slot(h, BASE).getItem() == Items.IRON_BOOTS, "the copy wasn't shown again");
          h.assertTrue(feet(p).getItem() == Items.IRON_BOOTS, "the real boots left the player's feet");
        });
  }

  @Test(maxTicks = 60)
  static void closingLeavesNoModsBehind(GameTestHelper h) {
    ServerPlayer p = open(h, true);
    steps(
        h,
        p::closeContainer,
        () -> {
          h.assertTrue(slot(h, SPRING).isEmpty(), "the stand-in mod stayed in the bench");
          h.assertTrue(slot(h, BASE).isEmpty(), "the shown copy stayed in the bench");
          h.assertFalse(droppedAny(h), "closing dropped something");
          h.assertTrue(hasSpring(h, feet(p)), "closing took the mod off the boots");
        });
  }

  @Test(maxTicks = 60)
  static void breakingDoesNotDoubleTheMod(GameTestHelper h) {
    open(h, true);
    steps(
        h,
        () -> h.destroyBlock(BARREL),
        () -> {
          for (Entity e : GuiTests.inArea(h))
            if (e instanceof ItemEntity ie) {
              ItemStack stack = ie.getItem();
              h.assertFalse(stack.getItem() == Items.RECOVERY_COMPASS, "the stand-in mod spilled");
              h.assertFalse(stack.getItem() == Items.IRON_BOOTS, "the shown copy spilled");
            }
        });
  }

  @Test(maxTicks = 60)
  static void plainBenchWithoutWornBoots(GameTestHelper h) {
    ServerPlayer p = open(h, false);
    steps(
        h,
        () -> h.assertTrue(slot(h, BASE).isEmpty(), "the bench showed boots nobody wears"),
        () -> {
          ItemStack boots = new ItemStack(Items.IRON_BOOTS);
          p.containerMenu.setCarried(boots);
          click(p, BASE);
        },
        () -> {
          h.assertTrue(slot(h, BASE).getItem() == Items.IRON_BOOTS, "a real item didn't go in");
          h.assertTrue(slot(h, OUT).getItem() == Items.IRON_BOOTS, "the normal bench gave no result");
        });
  }

  /** Places the bench and has a mock player open it, wearing iron boots with Spring if `wearing`. */
  private static ServerPlayer open(GameTestHelper h, boolean wearing) {
    for (int x = 0; x < 9; x++) for (int z = 0; z < 9; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
    GuiTests.run(h, "proof:gui/place_worn", BARREL);
    ServerPlayer p = GuiTests.namedPlayer(h, "test-mock-player");
    if (wearing) {
      ItemStack boots = new ItemStack(Items.IRON_BOOTS);
      boots.enchant(spring(h), 1);
      p.setItemSlot(EquipmentSlot.FEET, boots);
    }
    p.snapTo(h.absoluteVec(new Vec3(4.5, 2, 3.5)), 0, 0);
    h.useBlock(BARREL, p);
    return p;
  }

  private static net.minecraft.core.Holder<net.minecraft.world.item.enchantment.Enchantment> spring(GameTestHelper h) {
    return h.getLevel()
        .registryAccess()
        .lookupOrThrow(Registries.ENCHANTMENT)
        .getOrThrow(ResourceKey.create(Registries.ENCHANTMENT, Identifier.parse("proof:worn_spring")));
  }

  private static boolean hasSpring(GameTestHelper h, ItemStack stack) {
    var enchantments = stack.get(DataComponents.ENCHANTMENTS);
    return enchantments != null && enchantments.getLevel(spring(h)) > 0;
  }

  private static ItemStack feet(ServerPlayer p) {
    return p.getItemBySlot(EquipmentSlot.FEET);
  }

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

  private static ItemStack slot(GameTestHelper h, int n) {
    return h.getBlockEntity(BARREL, BarrelBlockEntity.class).getItem(n);
  }

  private static boolean droppedAny(GameTestHelper h) {
    for (Entity e : GuiTests.inArea(h)) if (e instanceof ItemEntity) return true;
    return false;
  }
}
