package dev.helix.profiler.mixin;

import net.minecraft.network.Connection;
import net.minecraft.server.network.ServerCommonPacketListenerImpl;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** A player's connection, which the game keeps protected. */
@Mixin(ServerCommonPacketListenerImpl.class)
public interface ListenerAccessor {
  @Accessor("connection")
  Connection helixprof$connection();
}
