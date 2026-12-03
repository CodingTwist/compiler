// Claims the tick functions each module's `register` adds, so they tick under that module.
import { advancementDefs } from "@helix-mc/helix/internal";
import type { Datapack, FunctionRef } from "@helix-mc/helix";
import type { ModuleRef } from "../module.interface";
import { getModuleFactory } from "../module.decorator";
import type { Graph } from "../graph";
import type { Emit } from "../tick-wiring/types";

/** A plugin's tick functions and the modules that used the plugin. */
export interface PluginTick {
  name: string;
  ticks: FunctionRef[];
  users: ModuleRef[];
}

/** What {@link registerAndClaimTicks} found: each module's claimed ticks, and the plugins' ticks. */
export interface ClaimedTicks {
  /** Run first in each module's `<path>/tick`, every tick. */
  owned: Map<ModuleRef, Emit[]>;
  /** Run from the root tick while any user is on, so they don't show up as a user's own work. */
  plugins: PluginTick[];
  /** A module's own function named `tick`, which becomes its `<path>/tick` rather than clash with it. */
  adopted: Map<ModuleRef, FunctionRef>;
  /** Advancements with a reward function each module added, so its switch can gate them. */
  rewards: Map<ModuleRef, string[]>;
}

/**
 * Runs each module's `register` and takes the tick-tagged functions it adds out of the root tick.
 *
 * A tick the module creates runs from that module's tick, wherever it is named. A plugin's tick is
 * returned with the modules that used it, so it can run while any of them is on. helix's own ticks (the clock) and ticks added after `register`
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
  const prefix = (pack: Datapack) => pack.functionName("x").slice(0, -1);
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
    const order = [
      ...graph.order.filter(getModuleFactory),
      ...graph.order.filter((ref) => !getModuleFactory(ref)),
    ];
    for (const ref of order) {
      const before = tagged();
      const advsBefore = advs();
      current = ref;
      register(ref);
      current = undefined;
      const { area } = graph.nodes.get(ref)!.meta;
      const group = dp.root.group(graph.paths.get(ref)!);
      // A plain root has no `<path>/tick` of its own, so there is nothing to clash with.
      const moduleTickName =
        ref === graph.root && !area ? undefined : group.functionName("tick");
      for (const fn of tagged()) {
        if (before.has(fn)) continue;
        if (!shared.some((start) => fn.startsWith(start))) {
          dp.untag(fn, "tick");
          const tick = dp.functionRef(fn)!;
          if (fn === moduleTickName) adopted.set(ref, tick);
          else claim(ref, () => tick.run());
        } else added.push(fn);
      }
      // ponytail: plugin rewards stay ungated; route them through their users if one needs it.
      const own = [...advs()].filter((key) => {
        const reward = advancementDefs(dp).get(key)!.rewardFn?.split(":")[1];
        return (
          !advsBefore.has(key) &&
          reward &&
          !shared.some((start) => reward.startsWith(start))
        );
      });
      if (own.length) rewards.set(ref, own);
    }
  } finally {
    dp.onPluginUse = undefined;
  }

  const plugins: PluginTick[] = [];
  for (const [name, list] of users) {
    const home = prefix(dp.root.plugin(name));
    const ticks = added.filter((fn) => fn.startsWith(home));
    if (!ticks.length || !list.length) continue;
    for (const fn of ticks) dp.untag(fn, "tick");
    plugins.push({
      name,
      ticks: ticks.map((fn) => dp.functionRef(fn)!),
      users: list,
    });
  }
  return { owned, plugins, adopted, rewards };
}
