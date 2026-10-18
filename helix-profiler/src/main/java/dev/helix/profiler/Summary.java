package dev.helix.profiler;

import java.nio.file.Path;
import java.util.Map;
import net.minecraft.ChatFormatting;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.network.chat.ClickEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.HoverEvent;
import net.minecraft.network.chat.MutableComponent;

/** The short chat summary of a finished session; `helix profile` does the digging. */
final class Summary {
  /** The game's tick budget, in ns. */
  private static final double TICK_NS = 50e6;

  /** Sends the headline numbers, the top functions and buttons to open the dump or run again. */
  static void send(CommandSourceStack src, Session s, Path file, String again) {
    int n = Math.max(s.ticks(), 1);
    Map<String, Long> self = s.selfByFunction();
    long avg = self.values().stream().mapToLong(Long::longValue).sum() / n;
    say(src, Component.empty()
        .append(Component.literal(s.ticks() + " ticks").withStyle(ChatFormatting.BOLD))
        .append(" · avg ").append(heat(avg, ms(avg) + " (" + share(avg) + ")"))
        .append(" · worst ").append(heat(s.worstNs(), ms(s.worstNs()))));
    self.entrySet().stream()
        .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
        .limit(3)
        .forEach(e -> say(src, Component.literal("  ")
            .append(heat(e.getValue() / n, String.format("%7.3f ms  ", e.getValue() / n / 1e6)))
            .append(Component.literal(e.getKey()).withStyle(ChatFormatting.AQUA))));
    String cli = "npx helix profile \"" + file.normalize() + "\"";
    say(src, button("[copy helix profile]", "dig in from the terminal:\n" + cli, new ClickEvent.CopyToClipboard(cli))
        .append(" ").append(button("[again]", again, new ClickEvent.RunCommand(again))));
  }

  private static void say(CommandSourceStack src, Component c) {
    src.sendSuccess(() -> c, false);
  }

  private static MutableComponent button(String text, String hover, ClickEvent click) {
    return Component.literal(text).withStyle(st -> st.withColor(ChatFormatting.GREEN)
        .withHoverEvent(new HoverEvent.ShowText(Component.literal(hover))).withClickEvent(click));
  }

  private static String ms(long ns) {
    return String.format("%.3f ms", ns / 1e6);
  }

  private static String share(long ns) {
    return String.format("%.1f%%", ns / TICK_NS * 100);
  }

  /** Colours `text` by how much of the tick budget `ns` is, matching `helix profile`: red from 10%, yellow from 2%. */
  private static MutableComponent heat(long ns, String text) {
    ChatFormatting c = ns >= 0.1 * TICK_NS ? ChatFormatting.RED : ns >= 0.02 * TICK_NS ? ChatFormatting.YELLOW : ChatFormatting.GREEN;
    return Component.literal(text).withStyle(c);
  }
}
