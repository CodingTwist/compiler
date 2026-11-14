package dev.helix.profiler;

import static net.minecraft.commands.Commands.argument;
import static net.minecraft.commands.Commands.literal;

import com.mojang.brigadier.arguments.IntegerArgumentType;
import com.mojang.brigadier.arguments.StringArgumentType;
import com.mojang.brigadier.context.CommandContext;
import java.nio.file.Path;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.minecraft.SharedConstants;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.storage.LevelResource;

/**
 * Times datapack functions in game.
 *
 * /helixprof run [seconds] captures for a while and /helixprof start|stop captures by hand. Each
 * writes a dump and a short chat summary; `helix profile` reads the dump for the full picture.
 * /helixprof mark <label> labels the current tick of a running capture.
 */
public final class HelixProfiler implements ModInitializer {
  /** The running session, or null. Mixins check this first so profiling costs nothing when off. */
  public static Session session;
  /** Time spent in queue entries nested inside the entry currently running. */
  private static long childNs;
  /** Who started the session, so a timed run can reply when it stops itself. */
  private static CommandSourceStack owner;

  /** Called around every command queue entry. */
  public static void entryDone(ProfilingTracer tracer, int depth, long elapsedNs, long savedChildNs) {
    long self = elapsedNs - childNs;
    childNs = savedChildNs + elapsedNs;
    if (session != null) tracer.record(session, depth, self);
  }

  public static long entryStart() {
    long saved = childNs;
    childNs = 0;
    return saved;
  }

  /** Stops a timed run once it has captured enough ticks. */
  public static void checkTimedStop() {
    if (session != null && session.ticks() >= session.stopAt) finish(owner);
  }

  @Override
  public void onInitialize() {
    CommandRegistrationCallback.EVENT.register((dispatcher, registries, selection) -> dispatcher.register(
        literal("helixprof")
            .requires(Commands.hasPermission(Commands.LEVEL_GAMEMASTERS))
            .then(literal("start").executes(ctx -> start(ctx, Integer.MAX_VALUE)))
            .then(literal("stop").executes(HelixProfiler::stop))
            .then(literal("mark")
                .then(argument("label", StringArgumentType.greedyString()).executes(HelixProfiler::mark)))
            .then(literal("run")
                .executes(ctx -> start(ctx, 5 * 20))
                .then(argument("seconds", IntegerArgumentType.integer(1, 600))
                    .executes(ctx -> start(ctx, IntegerArgumentType.getInteger(ctx, "seconds") * 20))))));
    CommandRegistrationCallback.EVENT.register((dispatcher, registries, selection) -> dispatcher.register(
        literal("helixlag")
            .requires(Commands.hasPermission(Commands.LEVEL_GAMEMASTERS))
            .then(argument("ms", IntegerArgumentType.integer(0, 2000)).executes(ctx -> {
              int ms = IntegerArgumentType.getInteger(ctx, "ms");
              Lag.set(ctx.getSource().getPlayerOrException(), ms);
              ctx.getSource().sendSuccess(() -> Component.literal(ms == 0 ? "fake ping off" : "fake ping " + ms + "ms"), false);
              return 1;
            }))));
  }

  private static int start(CommandContext<CommandSourceStack> ctx, int ticks) {
    session = new Session();
    session.stopAt = ticks;
    owner = ctx.getSource();
    String msg = ticks == Integer.MAX_VALUE
        ? "helix profiler started, /helixprof stop to see results"
        : "helix profiler running for " + ticks / 20 + "s...";
    owner.sendSuccess(() -> Component.literal(msg), false);
    return 1;
  }

  private static int stop(CommandContext<CommandSourceStack> ctx) {
    if (session == null) {
      ctx.getSource().sendFailure(Component.literal("helix profiler is not running"));
      return 0;
    }
    return finish(ctx.getSource()) ? 1 : 0;
  }

  private static int mark(CommandContext<CommandSourceStack> ctx) {
    if (session == null) {
      ctx.getSource().sendFailure(Component.literal("helix profiler is not running"));
      return 0;
    }
    String label = StringArgumentType.getString(ctx, "label");
    session.mark(label);
    ctx.getSource().sendSuccess(() -> Component.literal("marked tick " + session.ticks() + ": " + label), false);
    return 1;
  }

  /** Ends the session, writes the dump and sends the summary. */
  private static boolean finish(CommandSourceStack src) {
    String again = "/helixprof run " + Math.max(session.ticks() / 20, 1);
    Session s = session;
    session = null;
    owner = null;
    try {
      Path dir = src.getServer().getWorldPath(LevelResource.ROOT).resolve("helix-profile");
      Summary.send(src, s, s.write(dir, SharedConstants.getCurrentVersion().name()), again);
      return true;
    } catch (Exception e) {
      src.sendFailure(Component.literal("helix profiler: write failed: " + e));
      return false;
    }
  }
}
