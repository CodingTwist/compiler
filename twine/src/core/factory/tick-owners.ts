// Claims the tick functions each module's `register` adds, so they tick under that module.
import { Range, ScoreTarget } from "helix";
import { advancementDefs } from "helix/internal";
import type { Datapack, FunctionRef } from "helix";
import type { ModuleRef } from "../module.interface";
import { getModuleFactory } from "../module.decorator";
import type { Graph } from "../graph";
import type { Emit } from "../tick-wiring/types";

/** What {@link registerAndClaimTicks} found: each module's claimed ticks, and root-tick resets. */
export interface ClaimedTicks {
  /** Run first in each module's `<path>/tick`, every tick. */
  owned: Map<ModuleRef, Emit[]>;
  /** Run at the top of the root tick, before any module. */
  resets: Emit[];
  /** A module's own function named `tick`, which becomes its `<path>/tick` rather than clash with it. */
  adopted: Map<ModuleRef, FunctionRef>;
  /** Advancements with a reward function each module added, so its switch can gate them. */
  rewards: Map<ModuleRef, string[]>;
}

/**
 * Runs each module's `register` and takes the tick-tagged functions it adds out of the root tick.
 *
 * A tick the module creates runs from that module's tick, wherever it is named. A plugin's tick
 * runs from each module that used the plugin, at most once per tick. That way area gates and
 * disable switches stop them too. helix's own ticks (the clock) and ticks added after `register`
 * stay in the root tick. Shared per-tick work belongs in a plugin home (`dp.plugin(name)`).
 */
export function registerAndClaimTicks(
  dp: Datapack,
  graph: Graph,
  register: (ref: ModuleRef) => void,
): ClaimedTicks {
  const owned = new Map<ModuleRef, Emit[]>();
  const claim = (ref: ModuleRef, emit: Emit) =>
    owned.set(ref, [...(owned.get(ref) ?? []), emit]);
  const users = new Map<string, ModuleRef[]>();
  const added: string[] = [];
  const adopted = new Map<ModuleRef, FunctionRef>();
  const rewards = new Map<ModuleRef, string[]>();
  const tagged = () => new Set(dp.tags.get("tick") ?? []);
  const advs = () => new Set(advancementDefs(dp).keys());
  const prefix = (d: Datapack) => d.functionName("x").slice(0, -1);
  // Shared homes: plugins are placed by who uses them, and helix's own (the clock) stays at the root.
  const pluginRoot = prefix(dp.root.plugin("_")).slice(0, -"_/".length);
  const shared = [prefix(dp.root.group("helix")), pluginRoot];

  // ponytail: only uses inside `register` count; a module first using a plugin from onTick isn't a user.
  let current: ModuleRef | undefined;
  dp.onPluginUse = (name) => {
    const list = users.get(name) ?? [];
    if (current && !list.includes(current)) list.push(current);
    users.set(name, list);
  };
  try {
    // Factory-built modules (items) first, so any module's register can read their parts.
    const order = [...graph.order.filter(getModuleFactory), ...graph.order.filter((ref) => !getModuleFactory(ref))];
    for (const ref of order) {
      const before = tagged();
      const advsBefore = advs();
      current = ref;
      register(ref);
      current = undefined;
      const { area } = graph.nodes.get(ref)!.meta;
      const group = dp.root.group(graph.paths.get(ref)!);
      // A plain root has no `<path>/tick` of its own, so there is nothing to clash with.
      const moduleTickName = ref === graph.root && !area ? undefined : group.functionName("tick");
      for (const fn of tagged()) {
        if (before.has(fn)) continue;
        if (!shared.some((p) => fn.startsWith(p))) {
          dp.untag(fn, "tick");
          const tick = dp.functionRef(fn)!;
          if (fn === moduleTickName) adopted.set(ref, tick);
          else claim(ref, (c) => c.call(tick));
        } else added.push(fn);
      }
      // ponytail: plugin rewards stay ungated; route them through their users if one needs it.
      const own = [...advs()].filter((key) => {
        const reward = advancementDefs(dp).get(key)!.rewardFn?.split(":")[1];
        return !advsBefore.has(key) && reward && !shared.some((p) => reward.startsWith(p));
      });
      if (own.length) rewards.set(ref, own);
    }
  } finally {
    dp.onPluginUse = undefined;
  }

  const resets: Emit[] = [];
  for (const [plugin, list] of users) {
    const home = prefix(dp.root.plugin(plugin));
    const ticks = added.filter((fn) => fn.startsWith(home));
    if (!ticks.length || !list.length) continue;
    for (const fn of ticks) dp.untag(fn, "tick");
    const refs = ticks.map((fn) => dp.functionRef(fn)!);
    if (list.length === 1) {
      for (const r of refs) claim(list[0], (c) => c.call(r));
      continue;
    }
    // Several users: each calls it, a latch reset by the root tick lets only the first through.
    const ran = dp.objective("twine.ran").score(ScoreTarget(`#${plugin}`));
    const once: FunctionRef = dp.root.group("twine").createFunction(`plugin/${plugin}`);
    once.build((c) => {
      ran.set(1);
      for (const r of refs) c.call(r);
    });
    resets.push(() => ran.set(0));
    for (const user of list)
      claim(user, (c) =>
        c.execute().unlessScoreMatches(ran, Range.exactly(1)).run((b) => b.call(once)),
      );
  }
  return { owned, resets, adopted, rewards };
}
