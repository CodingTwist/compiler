// Per-module `disable` / `enable` functions for switching a module off in game.
import { Advancement, Range } from "helix";
import { advancementDefs } from "helix/internal";
import type { Datapack, FunctionRef, Score } from "helix";
import type { ModuleRef } from "../module.interface";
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
  const made = new Map<ModuleRef, { disable: FunctionRef; enable: FunctionRef }>();
  const gated = new Set(refs.filter((ref) => !forwards.has(ref)));
  const hooks = switchHooks(dp, graph, gated, switches);
  // Children first, so a forwarder's child already has its functions.
  for (const ref of refs) {
    const { meta, instance } = graph.nodes.get(ref)!;
    const path = graph.paths.get(ref)!;
    const group = dp.root.group(path);
    const make = (name: string) => {
      if (dp.functionRef(group.functionName(name, { public: true })))
        throw new Error(`Module "${meta.name}": \`${path}/${name}\` already exists; rename yours`);
      return group.public(name);
    };
    const target = forwards.get(ref);
    if (target) {
      const to = made.get(target)!;
      const own = { disable: make("disable"), enable: make("enable") };
      own.disable.build((ctx) => ctx.call(to.disable));
      own.enable.build((ctx) => ctx.call(to.enable));
      made.set(ref, own);
      continue;
    }
    const off = switches.score(meta.name);
    const deactivate = deactivateOf.get(ref);
    const disable = make("disable");
    disable.build((ctx) => {
      ctx.execute().ifScoreMatches(off, Range.exactly(1)).run((b) => b.return_(0));
      off.set(1);
      hooks(ctx, ref, "disable");
      if (deactivate)
        ctx
          .execute()
          .ifScoreMatches(flags.score(meta.name), Range.exactly(1))
          .run((b) => b.call(deactivate));
    });
    const enable = make("enable");
    enable.build((ctx) => {
      ctx.execute().unlessScoreMatches(off, Range.exactly(1)).run((b) => b.return_(0));
      off.set(0);
      hooks(ctx, ref, "enable");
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
    const kids = children.filter((c) => on.has(c));
    const own =
      meta.area || ownWork(ref) || instance.onTick || instance.onDisable || instance.onEnable ||
      getEventHandlers(instance).length > 0;
    if (own || kids.length !== 1 || graph.nodes.get(kids[0])!.meta.area) continue;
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
  const parent = new Map<ModuleRef, ModuleRef>();
  // ponytail: a shared import gates on its first parent's chain only.
  for (const [ref, node] of graph.nodes)
    for (const child of node.children) if (!parent.has(child)) parent.set(child, ref);
  for (const [ref, keys] of rewards) {
    // Each check blocks the reward when its score is 1 (`off`) or isn't 1 (`active`).
    const checks: { score: Score; blockedAt1: boolean }[] = [];
    for (let at: ModuleRef | undefined = ref; at; at = parent.get(at)) {
      const { name, area, trigger } = graph.nodes.get(at)!.meta;
      // A manual area may be turned on by its own reward, so only triggered areas gate. A
      // disabled area is never active, so its active check covers its switch too.
      if (area && trigger) checks.push({ score: flags.score(name), blockedAt1: false });
      else if (switched.has(at)) checks.push({ score: switches.score(name), blockedAt1: true });
    }
    if (!checks.length) continue;
    const one = Range.exactly(1);
    for (const key of keys) {
      const def = advancementDefs(dp).get(key)!;
      const reward = dp.functionRef(def.rewardFn!.split(":")[1])!;
      const advancement = Advancement(key.includes(":") ? key : `${dp.name}:${key}`);
      const path = key.replace(":", "/");
      const gate = dp.root
        .group("twine")
        .createFunction(
          `reward/${path.startsWith(privateRoot) ? path.slice(privateRoot.length) : path}`,
        );
      gate.build((ctx) => {
        for (const { score, blockedAt1 } of checks) {
          const ex = ctx.execute();
          (blockedAt1 ? ex.ifScoreMatches(score, one) : ex.unlessScoreMatches(score, one)).run((b) =>
            b.advancement().revokeOnly(b.self, advancement),
          );
        }
        let run = ctx.execute();
        for (const { score, blockedAt1 } of checks)
          run = blockedAt1 ? run.unlessScoreMatches(score, one) : run.ifScoreMatches(score, one);
        run.run((b) => b.call(reward));
      });
      def.reward(`${dp.name}:${gate.getName()}`);
    }
  }
}
