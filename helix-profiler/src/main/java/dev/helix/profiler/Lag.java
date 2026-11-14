package dev.helix.profiler;

import dev.helix.profiler.mixin.ConnectionAccessor;
import dev.helix.profiler.mixin.ListenerAccessor;
import io.netty.channel.Channel;
import io.netty.channel.ChannelDuplexHandler;
import io.netty.channel.ChannelHandlerContext;
import io.netty.channel.ChannelPromise;
import java.util.concurrent.TimeUnit;
import net.minecraft.server.level.ServerPlayer;

/**
 * Fakes ping for one player by holding their packets for half the round trip each way.
 *
 * Sits first in the pipeline so it works on the in-memory channel singleplayer uses too.
 */
final class Lag extends ChannelDuplexHandler {
  private static final String NAME = "helixprof_lag";
  private final long halfMs;

  private Lag(int pingMs) {
    halfMs = pingMs / 2;
  }

  /** Sets `player`'s fake ping in ms; 0 removes it. */
  static void set(ServerPlayer player, int pingMs) {
    Channel ch = ((ConnectionAccessor) ((ListenerAccessor) player.connection).helixprof$connection()).helixprof$channel();
    ch.eventLoop().execute(() -> {
      // ponytail: packets still held by the old delay can land after newer ones when it changes.
      if (ch.pipeline().get(NAME) != null) ch.pipeline().remove(NAME);
      if (pingMs > 0) ch.pipeline().addFirst(NAME, new Lag(pingMs));
    });
  }

  @Override
  public void channelRead(ChannelHandlerContext ctx, Object msg) {
    ctx.executor().schedule(() -> ctx.fireChannelRead(msg), halfMs, TimeUnit.MILLISECONDS);
  }

  @Override
  public void write(ChannelHandlerContext ctx, Object msg, ChannelPromise promise) {
    ctx.executor().schedule(() -> ctx.write(msg, promise), halfMs, TimeUnit.MILLISECONDS);
  }

  // Flushes wait too, or they would go out before the writes they belong to.
  @Override
  public void flush(ChannelHandlerContext ctx) {
    ctx.executor().schedule(ctx::flush, halfMs, TimeUnit.MILLISECONDS);
  }
}
