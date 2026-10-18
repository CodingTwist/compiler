package dev.helix.profiler;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.item.ItemStack;

/** One profiling run. Server thread only. */
public final class Session {
  /** stack path -> command -> {queue entries, selfNs}. */
  private final Map<String, Map<String, long[]>> frames = new HashMap<>();
  private Map<String, Map<String, long[]>> tickFrames;
  private Map<String, Map<String, long[]>> worstFrames = Map.of();
  /** stack path -> times that function was entered. */
  private final Map<String, long[]> calls = new HashMap<>();
  private Map<String, long[]> tickCalls;
  private Map<String, long[]> worstCalls = Map.of();
  private final long startNs = System.nanoTime();
  private int ticks;
  private int worstIndex = -1;
  private long worstNs;
  /** Function time of every tick, in ns. */
  private final List<Long> tickNs = new ArrayList<>();
  /** Each player's state whenever it changed, so a run shows what they did and when. */
  private final JsonArray players = new JsonArray();
  private final Map<UUID, String> lastState = new HashMap<>();
  /** Labels from `/helixprof mark`, at the tick they were set. */
  private final JsonArray marks = new JsonArray();
  private int markedAt = -1;
  /** One span per stretch between player changes and marks, so each action has its own timings. */
  private final JsonArray segments = new JsonArray();
  private Map<String, Map<String, long[]>> segFrames = new HashMap<>();
  private Map<String, long[]> segCalls = new HashMap<>();
  private int segFrom;
  private long segNs;
  /** Tick count at which a timed `/helixprof run` stops itself. */
  int stopAt = Integer.MAX_VALUE;

  void record(String path, String command, long selfNs) {
    add(frames, path, command, selfNs);
    if (tickFrames != null) add(tickFrames, path, command, selfNs);
  }

  void countCall(String path) {
    calls.computeIfAbsent(path, k -> new long[1])[0]++;
    if (tickCalls != null) tickCalls.computeIfAbsent(path, k -> new long[1])[0]++;
  }

  private static void add(Map<String, Map<String, long[]>> into, String path, String command, long ns) {
    long[] v = into.computeIfAbsent(path, k -> new HashMap<>()).computeIfAbsent(command, k -> new long[2]);
    v[0]++;
    v[1] += ns;
  }

  public void beginTick() {
    tickFrames = new HashMap<>();
    tickCalls = new HashMap<>();
  }

  public void endTick(long ns, List<ServerPlayer> online) {
    tickNs.add(ns);
    boolean changed = markedAt == ticks;
    for (ServerPlayer p : online) changed |= logPlayer(p);
    if (changed && ticks > segFrom) closeSegment();
    if (tickFrames != null) tickFrames.forEach((path, cmds) -> cmds.forEach((cmd, v) -> {
      long[] into = segFrames.computeIfAbsent(path, k -> new HashMap<>()).computeIfAbsent(cmd, k -> new long[2]);
      into[0] += v[0];
      into[1] += v[1];
    }));
    if (tickCalls != null) tickCalls.forEach((path, n) -> segCalls.computeIfAbsent(path, k -> new long[1])[0] += n[0]);
    segNs += ns;
    if (ns > worstNs) {
      worstNs = ns;
      worstIndex = ticks;
      worstFrames = tickFrames;
      worstCalls = tickCalls;
    }
    tickFrames = null;
    tickCalls = null;
    ticks++;
  }

  private void closeSegment() {
    JsonObject seg = new JsonObject();
    seg.addProperty("from", segFrom);
    seg.addProperty("to", ticks);
    seg.addProperty("ns", segNs);
    seg.add("calls", callsJson(segCalls));
    seg.add("frames", toJson(segFrames));
    segments.add(seg);
    segFrames = new HashMap<>();
    segCalls = new HashMap<>();
    segFrom = ticks;
    segNs = 0;
  }

  /** Logs `p` if their state changed since last tick; returns whether it did. */
  private boolean logPlayer(ServerPlayer p) {
    ItemStack hand = p.getMainHandItem();
    String held = hand.isEmpty() ? "" : BuiltInRegistries.ITEM.getKey(hand.getItem()).toString();
    String name = hand.isEmpty() ? "" : hand.getHoverName().getString();
    String key = held + "|" + name + "|" + p.isUsingItem() + p.isShiftKeyDown() + p.isSprinting();
    if (key.equals(lastState.put(p.getUUID(), key))) return false;
    JsonObject e = new JsonObject();
    e.addProperty("tick", ticks);
    e.addProperty("name", p.getGameProfile().name());
    e.addProperty("held", held);
    e.addProperty("itemName", name);
    e.addProperty("using", p.isUsingItem());
    e.addProperty("sneaking", p.isShiftKeyDown());
    e.addProperty("sprinting", p.isSprinting());
    players.add(e);
    return true;
  }

  /** Labels the current tick, e.g. "start holding". */
  void mark(String label) {
    JsonObject m = new JsonObject();
    m.addProperty("tick", ticks);
    m.addProperty("label", label);
    marks.add(m);
    markedAt = ticks;
  }

  /** Server ticks the session spanned. */
  int ticks() {
    return ticks;
  }

  /** The longest tick's function time, in ns. */
  long worstNs() {
    return worstNs;
  }

  /** Self time per function (last id in each stack), for the chat summary. */
  Map<String, Long> selfByFunction() {
    Map<String, Long> out = new HashMap<>();
    frames.forEach((path, cmds) -> {
      String fn = path.substring(path.lastIndexOf('\n') + 1);
      long ns = cmds.values().stream().mapToLong(v -> v[1]).sum();
      out.merge(fn.isEmpty() ? "(outside functions)" : fn, ns, Long::sum);
    });
    return out;
  }

  Path write(Path dir, String mc) throws IOException {
    JsonObject root = new JsonObject();
    root.addProperty("version", 1);
    root.addProperty("mc", mc);
    root.addProperty("ticks", ticks);
    root.addProperty("wallNs", System.nanoTime() - startNs);
    root.add("calls", callsJson(calls));
    root.add("frames", toJson(frames));
    JsonObject worst = new JsonObject();
    worst.addProperty("index", worstIndex);
    worst.addProperty("ns", worstNs);
    worst.add("calls", callsJson(worstCalls));
    worst.add("frames", toJson(worstFrames));
    root.add("worstTick", worst);
    JsonArray perTick = new JsonArray();
    tickNs.forEach(perTick::add);
    root.add("tickNs", perTick);
    root.add("players", players);
    root.add("marks", marks);
    if (ticks > segFrom) closeSegment();
    root.add("segments", segments);

    Files.createDirectories(dir);
    Path file = dir.resolve("profile-" + System.currentTimeMillis() + ".json");
    Files.writeString(file, new GsonBuilder().setPrettyPrinting().create().toJson(root));
    return file;
  }

  private static JsonArray stackJson(String path) {
    JsonArray stack = new JsonArray();
    if (!path.isEmpty()) List.of(path.split("\n")).forEach(stack::add);
    return stack;
  }

  private static JsonArray callsJson(Map<String, long[]> calls) {
    JsonArray out = new JsonArray();
    calls.forEach((path, n) -> {
      JsonObject c = new JsonObject();
      c.add("stack", stackJson(path));
      c.addProperty("count", n[0]);
      out.add(c);
    });
    return out;
  }

  private static JsonArray toJson(Map<String, Map<String, long[]>> frames) {
    JsonArray out = new JsonArray();
    frames.forEach((path, cmds) -> cmds.forEach((cmd, v) -> {
      JsonObject f = new JsonObject();
      f.add("stack", stackJson(path));
      f.addProperty("command", cmd);
      f.addProperty("entries", v[0]);
      f.addProperty("selfNs", v[1]);
      out.add(f);
    }));
    return out;
  }
}
