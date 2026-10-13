// Game tests for the lab crossbow's Scope in `tests/pack.ts`: a mock player sneaks with a loaded,
// scoped crossbow, scopes with it as a spyglass, and lets go to fire.
//
//   $ proof test scope
package proof;

import java.util.List;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.Registries;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityTypes;
import net.minecraft.world.entity.Pose;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.component.ChargedProjectiles;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.Vec3;

public final class ScopeTests {
  private ScopeTests() {}


  @Test(maxTicks = 40)
  static void scopedShotFires(GameTestHelper h) {
    for (int x = 0; x < 9; x++) for (int z = 0; z < 9; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
    ServerPlayer p = h.makeMockServerPlayerInLevel();
    p.snapTo(h.absoluteVec(new Vec3(4.5, 2, 4.5)), 0, 0);
    p.getInventory().setSelectedSlot(0);
    ItemStack bow = new ItemStack(Items.CROSSBOW);
    bow.enchant(h.getLevel().registryAccess().lookupOrThrow(Registries.ENCHANTMENT)
        .getOrThrow(ResourceKey.create(Registries.ENCHANTMENT, Identifier.parse("proof:mod_scope"))), 1);
    bow.set(DataComponents.CHARGED_PROJECTILES, ChargedProjectiles.ofNonEmpty(List.of(new ItemStack(Items.ARROW))));
    p.getInventory().setItem(0, bow);
    p.setPose(Pose.CROUCHING);
    p.setShiftKeyDown(true);
    h.runAtTickTime(3, () -> {
      h.assertTrue(p.getMainHandItem().getItem() == Items.SPYGLASS, "sneaking didn't make it a spyglass: " + p.getMainHandItem());
      p.getMainHandItem().use(h.getLevel(), p, InteractionHand.MAIN_HAND);
      h.assertTrue(p.isScoping(), "using it didn't scope");
      p.doTick(); // mock players don't tick themselves, and using_item fires from the tick
    });
    // The player isn't ticked again, which reads as letting go.
    h.runAtTickTime(6, () -> {
      h.assertTrue(p.getMainHandItem().getItem() == Items.CROSSBOW, "firing didn't give the crossbow back: " + p.getMainHandItem());
      h.assertTrue(p.getMainHandItem().get(DataComponents.CHARGED_PROJECTILES).isEmpty(), "firing didn't unload it");
      Entity bolt = null;
      for (Entity e : h.getLevel().getAllEntities()) if (e.getType() == EntityTypes.ARROW && e.entityTags().contains("crossbow.fast")) bolt = e;
      h.assertTrue(bolt != null, "no bolt was fired");
      // Yaw 0 looks south (+z); by now it has crossed the area and stuck in its wall.
      h.assertTrue(bolt.getZ() - p.getZ() > 5 && Math.abs(bolt.getX() - p.getX()) < 1, "the bolt didn't fly from the player: at " + bolt.position() + ", player at " + p.position());
      h.succeed();
    });
  }

  /** Like play: the player ticks every server tick, holds right-click for 10 ticks, then lets go. */
  @Test(maxTicks = 60)
  static void releasingAfterHoldingFires(GameTestHelper h) {
    for (int x = 0; x < 9; x++) for (int z = 0; z < 9; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
    ServerPlayer p = h.makeMockServerPlayerInLevel();
    p.snapTo(h.absoluteVec(new Vec3(4.5, 2, 4.5)), 0, 0);
    p.getInventory().setSelectedSlot(0);
    ItemStack bow = new ItemStack(Items.CROSSBOW);
    bow.enchant(h.getLevel().registryAccess().lookupOrThrow(Registries.ENCHANTMENT)
        .getOrThrow(ResourceKey.create(Registries.ENCHANTMENT, Identifier.parse("proof:mod_scope"))), 1);
    bow.set(DataComponents.CHARGED_PROJECTILES, ChargedProjectiles.ofNonEmpty(List.of(new ItemStack(Items.ARROW))));
    p.getInventory().setItem(0, bow);
    p.setShiftKeyDown(true);
    for (int t = 1; t < 30; t++) {
      int tick = t;
      h.runAtTickTime(t, () -> {
        if (tick == 5) p.getMainHandItem().use(h.getLevel(), p, InteractionHand.MAIN_HAND);
        if (tick == 15) p.releaseUsingItem();
        p.doTick();
        if (tick == 25) {
          h.assertTrue(p.getMainHandItem().getItem() == Items.CROSSBOW, "letting go didn't fire: " + p.getMainHandItem() + " tags " + p.entityTags());
          // From the player, not world spawn: it flew forward and stuck in the area's wall.
          boolean flew = false;
          for (Entity e : h.getLevel().getAllEntities())
            if (e.getType() == EntityTypes.ARROW && e.entityTags().contains("crossbow.fast") && e.getZ() - p.getZ() > 5 && Math.abs(e.getX() - p.getX()) < 1) flew = true;
          h.assertTrue(flew, "the bolt didn't fly forward from the player");
          h.succeed();
        }
      });
    }
  }

  /** Standing up while scoped, then letting go: no shot, and the crossbow comes back still loaded. */
  @Test(maxTicks = 60)
  static void standingUpCancelsTheShot(GameTestHelper h) {
    for (int x = 0; x < 9; x++) for (int z = 0; z < 9; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
    ServerPlayer p = h.makeMockServerPlayerInLevel();
    p.snapTo(h.absoluteVec(new Vec3(4.5, 2, 4.5)), 0, 0);
    p.getInventory().setSelectedSlot(0);
    ItemStack bow = new ItemStack(Items.CROSSBOW);
    bow.enchant(h.getLevel().registryAccess().lookupOrThrow(Registries.ENCHANTMENT)
        .getOrThrow(ResourceKey.create(Registries.ENCHANTMENT, Identifier.parse("proof:mod_scope"))), 1);
    bow.set(DataComponents.CHARGED_PROJECTILES, ChargedProjectiles.ofNonEmpty(List.of(new ItemStack(Items.ARROW))));
    p.getInventory().setItem(0, bow);
    p.setShiftKeyDown(true);
    for (int t = 1; t < 30; t++) {
      int tick = t;
      h.runAtTickTime(t, () -> {
        if (tick == 5) p.getMainHandItem().use(h.getLevel(), p, InteractionHand.MAIN_HAND);
        if (tick == 10) p.setShiftKeyDown(false);
        if (tick == 12)
          h.assertTrue(p.getMainHandItem().getItem() == Items.SPYGLASS, "it turned back while right-click was held");
        if (tick == 15) p.releaseUsingItem();
        p.doTick();
        if (tick == 25) {
          h.assertTrue(p.getMainHandItem().getItem() == Items.CROSSBOW, "letting go didn't give the crossbow back: " + p.getMainHandItem());
          h.assertFalse(p.getMainHandItem().get(DataComponents.CHARGED_PROJECTILES).isEmpty(), "it was unloaded");
          for (Entity e : h.getLevel().getAllEntities())
            h.assertFalse(e.getType() == EntityTypes.ARROW && e.distanceTo(p) < 20, "standing up still fired a bolt");
          h.succeed();
        }
      });
    }
  }
}
