package dev.helix.profiler.mixin;

import io.netty.channel.Channel;
import net.minecraft.network.Connection;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** A connection's netty channel, so /helixlag can add its delay to the pipeline. */
@Mixin(Connection.class)
public interface ConnectionAccessor {
  @Accessor("channel")
  Channel helixprof$channel();
}
