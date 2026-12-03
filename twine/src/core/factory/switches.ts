// Per-module `disable` / `enable` functions for switching a module off in game.
import { Advancement, Range } from "@helix-mc/helix";
import { advancementDefs } from "@helix-mc/helix/internal";
import type { Datapack, FunctionRef, Score } from "@helix-mc/helix";
import type { ModuleMetadata, ModuleRef } from "../module.interface";
import type { ActiveFlags, ModuleSwitches } from "../flags";
import type { Graph } from "../graph";
import { getEventHandlers } from "../events";
import { switchHooks } from "./switch-hooks";

/**
 * Builds public `<name>/disable` and `<name>/enable` for each module in `refs`.
 *
 * Disabling stops the module's tick subtree, runs `onDisable` for it and the modules below it, and
 * deactivates an active area so its `onDeactivate` runs. Enabling runs `onEnable` the same way and
 * lets a triggered area re-arm; a manual one stays off until activated. Each does nothing if the
 * module is already in that state, so hooks run once.
 */
export function buildSwitches(
  dp: Datapack,
  graph: Graph,
  refs: ModuleRef[],
  switches: ModuleSwitches,
  flags: ActiveFlags,
  deactivateOf: Map<ModuleRef, FunctionRef>,
  forwards: Map<ModuleRef, ModuleRef>,
): void {
  const made = new Map<
    ModuleRef,
    { disable: FunctionRef; enable: FunctionRef }
  >();
  const gated = new Set(refs.filter((ref) => !forwards.has(ref)));
  const hooks = switchHooks(dp, graph, gated, switches);
  // Children first, so a forwarder's child already has its functions.
  for (const ref of refs) {
    const { meta, instance } = graph.nodes.get(ref)!;
    const path = graph.paths.get(ref)!;
    const group = dp.root.group(path);
    const make = (name: string) => {
      if (dp.functionRef(group.functionName(name, { public: true })))
        throw new Error(
          `Module "${meta.name}": \`${path}/${name}\` already exists; rename yours`,
        );
      return group.public(name);
    };
    const target = forwards.get(ref);
    if (target) {
      const to = made.get(target)!;
      const own = { disable: make("disable"), enable: make("enable") };
      own.disable.build(() => to.disable.run());
      own.enable.build(() => to.enable.run());
      made.set(ref, own);
      continue;
    }
    const off = switches.score(meta.name);
    const deactivate = deactivateOf.get(ref);
    const disable = make("disable");
    disable.build((asCaller) => {
      asCaller
        .execute()
        .ifScoreMatches(off, Range.exactly(1))
        .run((asCallerOff) => asCallerOff.return_(0));
      off.set(1);
      hooks(asCaller, ref, "disable");
      if (deactivate)
        asCaller
          .execute()
          .ifScoreMatches(flags.score(meta.name), Range.exactly(1))
          .run(() => deactivate.run());
    });
    const enable = make("enable");
    enable.build((asCaller) => {
      asCaller
        .execute()
        .unlessScoreMatches(off, Range.exactly(1))
        .run((asCallerOff) => asCallerOff.return_(0));
      off.set(0);
      hooks(asCaller, ref, "enable");
    });
    made.set(ref, { disable, enable });
  }
}

/**
 * Finds the switched modules that do nothing but forward to one switched child, mapped to that child.
 *
 * Switching such a module off is the same as switching its child off, so it shares the child's
 * switch and the tick checks one score instead of two.
 */
export function findForwarders(
  graph: Graph,
  switched: ModuleRef[],
  ownWork: (ref: ModuleRef) => boolean,
): Map<ModuleRef, ModuleRef> {
  const on = new Set(switched);
  const forwards = new Map<ModuleRef, ModuleRef>();
  for (const ref of switched) {
    const { instance, meta, children } = graph.nodes.get(ref)!;
    const kids = children.filter((child) => on.has(child));
    const own =
      meta.area ||
      ownWork(ref) ||
      instance.onTick ||
      instance.onDisable ||
      instance.onEnable ||
      getEventHandlers(instance).length > 0;
    if (own || kids.length !== 1 || graph.nodes.get(kids[0])!.meta.area)
      continue;
    forwards.set(ref, kids[0]);
  }
  return forwards;
}

/**
 * Points each module's advancement rewards through a gate on its switches and areas.
 *
 * Rewards run outside the tick, so without this a disabled module or a dormant area still answers
 * a punch. While blocked, the gate revokes the advancement so it re-arms and fires again later.
 */
export function gateRewards(
  dp: Datapack,
  graph: Graph,
  rewards: Map<ModuleRef, string[]>,
  switched: Set<ModuleRef>,
  switches: ModuleSwitches,
  flags: ActiveFlags,
): void {
  const privateRoot = dp.root.functionName("x").slice(0, -1);
  // A manual area may be turned on by its own reward, so only triggered areas gate.
  const checksOf = gateChecks(graph, switched, switches, flags, (meta) =>
    Boolean(meta.trigger),
  );
  for (const [ref, keys] of rewards) {
    const checks = checksOf(ref);
    if (!checks.length) continue;
    const one = Range.exactly(1);
    for (const key of keys) {
      const def = advancementDefs(dp).get(key)!;
      const reward = dp.functionRef(def.rewardFn!.split(":")[1])!;
      const advancement = Advancement(
        key.includes(":") ? key : `${dp.name}:${key}`,
      );
      const path = key.replace(":", "/");
      const gate = dp.root
        .group("twine")
        .createFunction(
          `reward/${path.startsWith(privateRoot) ? path.slice(privateRoot.length) : path}`,
        );
      gate.build((asPlayer) => {
        for (const { score, blockedAt1 } of checks) {
          const ex = asPlayer.execute();
          (blockedAt1
            ? ex.ifScoreMatches(score, one)
            : ex.unlessScoreMatches(score, one)
          ).run((asPlayerBlocked) => asPlayerBlocked.self.advancements.revoke(advancement));
        }
        let run = asPlayer.execute();
        for (const { score, blockedAt1 } of checks)
          run = blockedAt1
            ? run.unlessScoreMatches(score, one)
            : run.ifScoreMatches(score, one);
        run.run(() => reward.run());
      });
      def.reward(`${dp.name}:${gate.getName()}`);
    }
  }
}

/** One score that blocks a gated body: when it is 1 (a switch is off), or isn't 1 (an area is inactive). */
export interface GateCheck {
  score: Score;
  blockedAt1: boolean;
}

/**
 * Returns the checks that keep a module's out-of-tick body behind its switches and areas, up its
 * first parent's chain. `areaGates` picks which areas count.
 */
export function gateChecks(
  graph: Graph,
  switched: Set<ModuleRef>,
  switches: ModuleSwitches,
  flags: ActiveFlags,
  areaGates: (meta: ModuleMetadata) => boolean,
): (ref: ModuleRef) => GateCheck[] {
  // ponytail: a shared import gates on its first parent's chain only.
  const chains = gateChains(graph, switched, switches, flags, areaGates);
  return (ref) => chains(ref)[0];
}

/**
 * Returns one list of checks per path from the root to a module, as the tick reaches it by each
 * parent. The first list follows first parents.
 */
export function gateChains(
  graph: Graph,
  switched: Set<ModuleRef>,
  switches: ModuleSwitches,
  flags: ActiveFlags,
  areaGates: (meta: ModuleMetadata) => boolean,
): (ref: ModuleRef) => GateCheck[][] {
  const parents = new Map<ModuleRef, ModuleRef[]>();
  for (const [ref, node] of graph.nodes)
    for (const child of node.children)
      parents.set(child, [...(parents.get(child) ?? []), ref]);
  const chains = (ref: ModuleRef): GateCheck[][] => {
    const { meta } = graph.nodes.get(ref)!;
    // A disabled area is never active, so its active check covers its switch too.
    const own: GateCheck[] =
      meta.area && areaGates(meta)
        ? [{ score: flags.score(meta.name), blockedAt1: false }]
        : switched.has(ref)
          ? [{ score: switches.score(meta.name), blockedAt1: true }]
          : [];
    const up = parents.get(ref);
    return up ? up.flatMap(chains).map((rest) => [...own, ...rest]) : [own];
  };
  return chains;
}
