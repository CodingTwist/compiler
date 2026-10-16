// Game tests for the spool GUI (`dp.gui`) in `tests/pack.ts`: a mock player opens the barrel and
// clicks through its menu, and each test reads the barrel, the cursor and the world back.
//
//   $ proof test gui
package proof;

import com.mojang.authlib.GameProfile;
import io.netty.channel.embedded.EmbeddedChannel;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.Registries;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.Connection;
import net.minecraft.network.protocol.PacketFlow;
import net.minecraft.resources.Identifier;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.network.CommonListenerCookie;
import net.minecraft.world.Container;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityTypes;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.Pose;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.inventory.ContainerInput;
import net.minecraft.world.item.CrossbowItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.component.ChargedProjectiles;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.item.enchantment.Enchantments;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.entity.BarrelBlockEntity;
import net.minecraft.world.phys.Vec3;

public final class GuiTests {
  private GuiTests() {}

  /** The barrel sits at eye height of a player standing two blocks north of it. */
  private static final BlockPos BARREL = new BlockPos(4, 3, 5);

  private static final int BASE = 11, MOD = 2, OUT = 15, PING = 24, FILLER = 0;
  private static final int ARROWS = 6, FIRE = 7, PICK = 16;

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
  @Test(maxTicks = 100)
  static void offhandCartEditsTheCrossbowInPlace(GameTestHelper h) {
    ServerPlayer p = standing(h);
    ItemStack loaded = new ItemStack(Items.CROSSBOW);
    loaded.set(DataComponents.CHARGED_PROJECTILES, ChargedProjectiles.ofNonEmpty(List.of(new ItemStack(Items.ARROW))));
    Entity[] cart = new Entity[1];
    steps(
        h,
        join(
        new Runnable[] {
        // Sneaking, as F without sneaking sends an off-hand crossbow back to cycle its arrows.
        () -> {
          p.setPose(Pose.CROUCHING);
          p.setItemSlot(EquipmentSlot.OFFHAND, loaded);
        },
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
          p.setPose(Pose.STANDING);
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
        }
        },
        magazineSteps(h, p)));
  }

  /** Two players each editing their own off-hand crossbow, side by side. */
  @Test(maxTicks = 60)
  static void twoOffhandEditorsKeepTheirOwnSnapshot(GameTestHelper h) {
    ServerPlayer a = standing(h, "alex", 2.5);
    ServerPlayer b = standing(h, "blake", 6.5);
    ItemStack[] shown = new ItemStack[2];
    steps(
        h,
        () -> {
          for (ServerPlayer p : List.of(a, b)) {
            p.setPose(Pose.CROUCHING);
            p.setItemSlot(EquipmentSlot.OFFHAND, multishot(h));
          }
        },
        () -> {
          shown[0] = ((Container) cartOf(h, a)).getItem(BASE);
          shown[1] = ((Container) cartOf(h, b)).getItem(BASE);
          h.assertTrue(shown[0].isEnchanted() && shown[1].isEnchanted(), "a cart didn't show its crossbow");
        },
        () -> {
          // A cart that resyncs redraws the shown crossbow, which makes a new stack.
          h.assertTrue(((Container) cartOf(h, a)).getItem(BASE) == shown[0], "an idle cart resynced");
          h.assertTrue(((Container) cartOf(h, b)).getItem(BASE) == shown[1], "an idle cart resynced");
          a.interactOn(cartOf(h, a), InteractionHand.MAIN_HAND, Vec3.ZERO);
          click(a, MOD);
        },
        () -> {
          h.assertFalse(a.getOffhandItem().isEnchanted(), "taking the mod out left it on the crossbow");
          h.assertTrue(b.getOffhandItem().isEnchanted(), "the other player's crossbow lost its mod");
        });
  }

  /** Only the player who opened the bench is linked to it, not one standing nearer. */
  @Test(maxTicks = 40)
  static void benchReachesOnlyItsViewers(GameTestHelper h) {
    ServerPlayer a = open(h, "alex");
    ServerPlayer b = namedPlayer(h, "blake");
    b.snapTo(h.absoluteVec(new Vec3(4.5, 2, 6.5)), 0, 0);
    steps(
        h,
        () -> {
          h.assertTrue(a.entityTags().contains("gui.viewing"), "the opener wasn't reached");
          h.assertFalse(b.entityTags().contains("gui.viewing"), "a bystander was reached");
        });
  }

  /**
   * Steps that store fire arrows in the main-hand crossbow's magazine, pick and fire them, and give
   * the loaded one back in the off hand. Mock players share one name, so this can't be its own test.
   */
  private static Runnable[] magazineSteps(GameTestHelper h, ServerPlayer p) {
    Entity[] cart = new Entity[1];
    return new Runnable[] {
        () -> {
          p.setPose(Pose.CROUCHING);
          p.setItemSlot(EquipmentSlot.OFFHAND, p.getInventory().getItem(0));
          p.getInventory().setItem(0, ItemStack.EMPTY);
          run(h, "proof:gui/give_fire", new BlockPos(4, 2, 4));
        },
        () -> {
          p.setPose(Pose.STANDING);
          cart[0] = cart(h);
          h.assertTrue(cart[0] != null, "an offhand crossbow made no cart");
          ItemStack fire = p.getInventory().getItem(0);
          h.assertTrue(fire.getHoverName().getString().equals("Fire Arrow"), "the fire arrow is called " + fire.getHoverName().getString());
          p.getInventory().setItem(0, ItemStack.EMPTY);
          p.interactOn(cart[0], InteractionHand.MAIN_HAND, Vec3.ZERO);
          put(p, FIRE, fire);
          put(p, ARROWS, new ItemStack(Items.ARROW, 5));
        },
        () -> {
          String mag = data(p.getOffhandItem());
          h.assertTrue(mag.contains("count:4") && mag.contains("count:5"), "the arrows weren't stored on the crossbow: " + mag);
          click(p, PICK);
        },
        () -> {
          h.assertTrue(data(p.getOffhandItem()).contains("pick:1"), "the button didn't pick fire arrows");
          h.assertTrue(p.containerMenu.getCarried().isEmpty(), "the player kept the button");
          p.closeContainer();
          p.getInventory().setItem(0, p.getOffhandItem());
          p.setItemSlot(EquipmentSlot.OFFHAND, ItemStack.EMPTY);
        },
        // No arrows anywhere: it charges anyway, and gets Magazine while charging.
        () -> {
          h.assertTrue(loadedWith(p.getMainHandItem()) == null, "it loaded before being charged");
          p.getMainHandItem().use(h.getLevel(), p, InteractionHand.MAIN_HAND);
          h.assertTrue(p.isUsingItem(), "an empty crossbow with no arrows didn't start charging");
          p.doTick(); // mock players don't tick themselves, and using_item fires from the tick
        },
        () -> {
          h.assertTrue(enchants(p.getMainHandItem()).contains("magazine"), "charging didn't add Magazine: " + enchants(p.getMainHandItem()));
          charge(p);
        },
        () -> {
          ItemStack bow = p.getMainHandItem();
          h.assertTrue(bow.getItem() == Items.CROSSBOW, "the crossbow used itself up");
          h.assertTrue(loadedWith(bow) == Items.TIPPED_ARROW, "the charge didn't load a fire arrow: " + loadedWith(bow));
          h.assertTrue(enchants(bow).contains("fire_bolts"), "a loaded fire arrow didn't bring Fire Bolts");
          h.assertTrue(data(bow).contains("count:3"), "loading didn't use an arrow: " + data(bow));
          bow.use(h.getLevel(), p, InteractionHand.MAIN_HAND);
          boolean burning = false;
          for (Entity e : inArea(h)) if (e.getType() == EntityTypes.ARROW && e.isOnFire()) burning = true;
          h.assertTrue(burning, "the fire arrow isn't burning");
        },
        () -> {
          h.assertTrue(loadedWith(p.getMainHandItem()) == null, "it reloaded without charging");
          p.getMainHandItem().use(h.getLevel(), p, InteractionHand.MAIN_HAND);
          charge(p);
        },
        () -> {
          ItemStack bow = p.getMainHandItem();
          h.assertTrue(loadedWith(bow) == Items.TIPPED_ARROW, "the second charge didn't load a fire arrow");
          h.assertTrue(data(bow).contains("count:2"), "the reload didn't use an arrow: " + data(bow));
          // Sneak + F: it stays in the off hand and gives the loaded arrow back.
          p.setPose(Pose.CROUCHING);
          p.setItemSlot(EquipmentSlot.OFFHAND, bow);
          p.getInventory().setItem(0, ItemStack.EMPTY);
        },
        () -> {
          ItemStack bow = p.getOffhandItem();
          h.assertTrue(loadedWith(bow) == null, "the off hand kept it loaded");
          h.assertTrue(data(bow).contains("count:3"), "the loaded arrow wasn't given back: " + data(bow));
          // The menu's button picks kinds it has none of, unlike F.
          p.interactOn(cart(h), InteractionHand.MAIN_HAND, Vec3.ZERO);
          click(p, PICK);
        },
        () -> {
          h.assertTrue(data(p.getOffhandItem()).contains("pick:2"), "the button didn't pick ice: " + data(p.getOffhandItem()));
          p.closeContainer();
          p.setPose(Pose.STANDING);
          p.getInventory().setItem(0, p.getOffhandItem());
          p.setItemSlot(EquipmentSlot.OFFHAND, ItemStack.EMPTY);
        },
        () -> {
          p.getMainHandItem().use(h.getLevel(), p, InteractionHand.MAIN_HAND);
          charge(p);
        },
        () -> {
          // Ice is picked, but it has none, so it falls back to the arrows it has.
          h.assertTrue(data(p.getMainHandItem()).contains("pick:0"), "an empty pick didn't fall back: " + data(p.getMainHandItem()));
          h.assertTrue(loadedWith(p.getMainHandItem()) == Items.ARROW, "it didn't load the kind it has");
          p.getMainHandItem().use(h.getLevel(), p, InteractionHand.MAIN_HAND);
          p.getMainHandItem().remove(DataComponents.CUSTOM_DATA);
        },
        // An empty magazine never finishes charging.
        () -> {
          p.getMainHandItem().use(h.getLevel(), p, InteractionHand.MAIN_HAND);
          charge(p);
        },
        () -> {
          h.assertFalse(CrossbowItem.isCharged(p.getMainHandItem()), "an empty magazine loaded: " + loadedWith(p.getMainHandItem()));
          h.assertTrue(enchants(p.getMainHandItem()).contains("empty"), "an empty magazine wasn't marked Empty");
        }
    };
  }


  /**
   * Holds right-click on the main-hand crossbow until it's charged, then lets go. A crossbow loads
   * during its use ticks, and mock players don't tick themselves.
   */
  private static void charge(ServerPlayer p) {
    for (int i = 0; i < 40 && !CrossbowItem.isCharged(p.getMainHandItem()); i++) p.doTick();
    p.releaseUsingItem();
    p.tick(); // sends the loaded stack, which fires inventory_changed
  }

  /** An item's enchantments, as text. */
  private static String enchants(ItemStack stack) {
    return String.valueOf(stack.get(DataComponents.ENCHANTMENTS));
  }

  /** The item a crossbow is loaded with, or null. */
  private static Item loadedWith(ItemStack bow) {
    ChargedProjectiles c = bow.get(DataComponents.CHARGED_PROJECTILES);
    return c == null || c.isEmpty() ? null : c.itemCopies().findFirst().orElseThrow().getItem();
  }

  /** An item's `custom_data` as SNBT. */
  private static String data(ItemStack stack) {
    CustomData d = stack.get(DataComponents.CUSTOM_DATA);
    return d == null ? "" : d.copyTag().toString();
  }

  /** An unloaded crossbow with multishot. */
  private static ItemStack multishot(GameTestHelper h) {
    ItemStack stack = new ItemStack(Items.CROSSBOW);
    stack.enchant(h.getLevel().registryAccess().lookupOrThrow(Registries.ENCHANTMENT).getOrThrow(Enchantments.MULTISHOT), 1);
    return stack;
  }

  /** Stands a mock player on a floor, selecting hotbar slot 0. */
  private static ServerPlayer standing(GameTestHelper h) {
    return standing(h, "test-mock-player", 4.5);
  }

  /** Stands a named mock player on a floor at `x`, selecting hotbar slot 0. */
  private static ServerPlayer standing(GameTestHelper h, String name, double x) {
    for (int bx = 0; bx < 9; bx++) for (int z = 0; z < 9; z++) h.setBlock(new BlockPos(bx, 1, z), Blocks.STONE);
    ServerPlayer p = namedPlayer(h, name);
    p.snapTo(h.absoluteVec(new Vec3(x, 2, 4.5)), 0, 0);
    p.getInventory().setSelectedSlot(0);
    return p;
  }

  /**
   * A creative mock player with its own name, so it has its own scores.
   *
   * What `makeMockServerPlayerInLevel` does, which names every player "test-mock-player".
   */
  private static ServerPlayer namedPlayer(GameTestHelper h, String name) {
    CommonListenerCookie cookie = CommonListenerCookie.createInitial(new GameProfile(UUID.randomUUID(), name), false);
    var server = h.getLevel().getServer();
    ServerPlayer p =
        new ServerPlayer(server, h.getLevel(), cookie.gameProfile(), cookie.clientInformation()) {
          @Override
          public GameType gameMode() {
            return GameType.CREATIVE;
          }
        };
    Connection connection = new Connection(PacketFlow.SERVERBOUND);
    new EmbeddedChannel(connection);
    server.getPlayerList().placeNewPlayer(connection, p, cookie);
    return p;
  }

  /** The cart around `p`'s eyes. */
  private static Entity cartOf(GameTestHelper h, ServerPlayer p) {
    for (Entity e : inArea(h))
      if (e.getType() == EntityTypes.CHEST_MINECART && e.getBoundingBox().contains(p.getEyePosition())) return e;
    throw h.assertionException("no cart around " + p.getGameProfile().name());
  }

  private static Entity cart(GameTestHelper h) {
    for (Entity e : inArea(h))
      if (e.getType() == EntityTypes.CHEST_MINECART && e.entityTags().contains("gui.bench.cart")) return e;
    return null;
  }

  /** Places the GUI barrel, stands a mock player facing it and opens it. */
  private static ServerPlayer open(GameTestHelper h) {
    return open(h, "test-mock-player");
  }

  private static ServerPlayer open(GameTestHelper h, String name) {
    for (int x = 0; x < 9; x++) for (int z = 0; z < 9; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
    run(h, "proof:gui/place", BARREL);
    ServerPlayer p = namedPlayer(h, name);
    // Yaw 0 faces south (+z), straight at the barrel.
    p.snapTo(h.absoluteVec(new Vec3(4.5, 2, 3.5)), 0, 0);
    h.useBlock(BARREL, p);
    return p;
  }

  private static Runnable[] join(Runnable[] a, Runnable[] b) {
    return java.util.stream.Stream.concat(java.util.Arrays.stream(a), java.util.Arrays.stream(b)).toArray(Runnable[]::new);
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
