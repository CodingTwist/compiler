package dev.helix.profiler.mixin;

import com.llamalad7.mixinextras.injector.wrapmethod.WrapMethod;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import dev.helix.profiler.HelixProfiler;
import dev.helix.profiler.Session;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.ServerFunctionManager;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;

/** Tick boundaries, for the worst-tick capture, and timed runs. */
@Mixin(ServerFunctionManager.class)
abstract class ServerFunctionManagerMixin {
  @Shadow @Final private MinecraftServer server;

  @WrapMethod(method = "tick")
  private void helixprof$tick(Operation<Void> original) {
    Session s = HelixProfiler.session;
    if (s == null) {
      original.call();
      return;
    }
    s.beginTick();
    long t0 = System.nanoTime();
    try {
      original.call();
    } finally {
      s.endTick(System.nanoTime() - t0, server.getPlayerList().getPlayers());
    }
    HelixProfiler.checkTimedStop();
  }
}
