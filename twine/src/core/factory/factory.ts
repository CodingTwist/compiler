// `DatapackFactory`: builds a datapack from a root module.
import "reflect-metadata";
import path from "path";
import { Datapack, ignoreSourceFrames, v1_20_4 } from "@helix-mc/helix";
import { difficulty } from "@helix-mc/spool/plugins/difficulty";
import type { BuildEnv, ModuleClass, ModuleRef } from "../module.interface";
import { buildEnv, setBuildEnv } from "../env";
import { setModulePaths } from "../module-fn";
import { wireItemHandlers } from "../../item/handlers";
import { buildHeld } from "../../item/held";
import { buildItemMenu } from "../../item/menu";
import { buildItemRefresh } from "../../item/refresh";
import { buildMobMenu } from "../../mob/menu";
import { currentBuild, startItemBuild } from "../../item/state";
import { ActiveFlags, ModuleSwitches } from "../flags";
import { EventLatches } from "../events";
import { buildGraph, needsTickMemo, resolveDimensions } from "../graph";
import { emitArea, wireTick, type Wiring } from "../tick-wiring";
import { consolidateTick } from "./consolidate";
import { buildLifecycle } from "./lifecycle";
import { assignRooms } from "../rooms";
import type { FactoryOptions } from "./options";
import { makePhaseAllocator } from "./phase";
import { scopeFor } from "./scope";
import {
  buildSwitches,
  findForwarders,
  gateChains,
  gateChecks,
  gateRewards,
} from "./switches";
import { emitPluginTicks } from "./plugin-ticks";
import { registerAndClaimTicks } from "./tick-owners";

// Debug source tracking: lines twine emits itself point at twine, not the user's code.
// `../../..` is the package root from `dist/core/factory/`; update it if this file moves.
ignoreSourceFrames(path.resolve(__dirname, "../../.."), { framework: true });

/**
 * Builds a {@link Datapack} from a root module, like NestJS's `NestFactory.create`.
 *
 * `area` modules gate their subtree: its ticks only run while the area's `active` flag is `1`, so a
 * dormant area costs one check per tick. Areas get `<name>/activate` and `<name>/deactivate`.
 */
export class DatapackFactory {
  /** Builds a new Datapack from the module tree rooted at `root`. */
  static create(root: ModuleClass, opts: FactoryOptions): Datapack {
    const dp = new Datapack(opts.name, opts.version ?? v1_20_4, opts.target, {
      debug: opts.debug,
    });
    return DatapackFactory.mount(dp, root, opts);
  }

  /**
   * Wires the module tree into an existing `dp`, e.g. the one the `helix` CLI created.
   * {@link create} does this on a new Datapack.
   */
  static mount(
    dp: Datapack,
    root: ModuleClass,
    opts: { env?: BuildEnv; only?: string[] } = {},
  ): Datapack {
    const flags = new ActiveFlags(dp);
    const latches = new EventLatches(dp);
    // Resolved once and published, so `isDev()` agrees with how the graph was pruned.
    const env = opts.env ?? buildEnv();
    setBuildEnv(env);

    const graph = buildGraph(root, env, opts.only);
    if (!graph.nodes.size) return dp; // `only` selected no modules
    setModulePaths(dp, graph.paths);
    startItemBuild(dp, graph);

    // ponytail: every twine pack gets this, used or not; gate on use if that ever matters.
    difficulty(dp);

    // Each module's dimension, so its lifecycle, ticks and functions run where the module is.
    const dims = resolveDimensions(graph);

    const switches = new ModuleSwitches(dp);
    // ponytail: a shared import checks its first parent's chain only, like gateRewards.
    const parent = new Map<ModuleRef, ModuleRef>();
    for (const [ref, node] of graph.nodes)
      for (const child of node.children)
        if (!parent.has(child)) parent.set(child, ref);
    // Unswitched modules' scores are never set, so checking them too is harmless.
    const offsOf = (ref: ModuleRef) => {
      const offs = [];
      for (let at: ModuleRef | undefined = ref; at; at = parent.get(at))
        offs.push(switches.score(graph.nodes.get(at)!.meta.name));
      return offs;
    };

    // register: arbitrary one-off setup, children-first. Tick functions it adds tick under the module.
    const { owned, plugins, adopted, rewards } = registerAndClaimTicks(
      dp,
      graph,
      (ref) => {
        const { instance, meta } = graph.nodes.get(ref)!;
        const group = dp.root.group(graph.paths.get(ref)!);
        instance.register?.(
          group,
          scopeFor(group, meta.name, dims.get(ref), offsOf(ref)),
        );
        wireItemHandlers(group, instance, ref);
      },
    );

    // load: seed every area's flag, then run all (ungated) load bodies.
    const loaders = graph.order.filter(
      (ref) => graph.nodes.get(ref)!.instance.onLoad,
    );
    const areas = graph.order.filter((ref) => graph.nodes.get(ref)!.meta.area);
    if (loaders.length || areas.length) {
      dp.load((asServer) => {
        for (const ref of areas) {
          const { meta } = graph.nodes.get(ref)!;
          flags.setDefault(asServer, meta.name, meta.activeByDefault ?? false);
        }
        for (const ref of loaders) graph.nodes.get(ref)!.instance.onLoad!(asServer);
      });
    }

    const rooms = assignRooms(dp, graph, areas);
    const { activateOf, deactivateOf, enterOf } = buildLifecycle({
      dp,
      graph,
      flags,
      switches,
      latches,
      dims,
      areas,
      rooms,
    });

    // tick: one tree walk. An area's ticks, its children's ticks, and its children's triggers are
    // all behind its `active` flag, so a dormant area costs one check.
    const needsTick = needsTickMemo(
      graph,
      (ref) => Boolean(owned.get(ref)?.length) || adopted.has(ref),
    );
    const rootIsArea = graph.nodes.get(graph.root)!.meta.area;
    // A module that ticks, answers an advancement or has a disable hook can be switched off in
    // game; a plain root can't, as it is the pack.
    const held = currentBuild().held;
    const holds = (ref: ModuleRef) => held.some((handler) => handler.ref === ref);
    const usesPlugin = (ref: ModuleRef) =>
      plugins.some((plugin) => plugin.users.includes(ref));
    const switched = graph.order.filter((ref) => {
      const { instance } = graph.nodes.get(ref)!;
      const has =
        needsTick(ref) ||
        rewards.has(ref) ||
        holds(ref) ||
        usesPlugin(ref) ||
        instance.onDisable ||
        instance.onEnable;
      return has && (rootIsArea || ref !== graph.root);
    });
    const forwards = findForwarders(
      graph,
      switched,
      (ref) =>
        Boolean(owned.get(ref)?.length) ||
        adopted.has(ref) ||
        rewards.has(ref) ||
        holds(ref) ||
        usesPlugin(ref),
    );
    buildSwitches(dp, graph, switched, switches, flags, deactivateOf, forwards);
    const gated = new Set(switched.filter((ref) => !forwards.has(ref)));
    gateRewards(dp, graph, rewards, gated, switches, flags);
    // Every area gates, as in the tick.
    const tickGates = gateChecks(graph, gated, switches, flags, () => true);
    buildHeld(dp, held, tickGates);
    buildItemMenu(dp, currentBuild().parts);
    buildItemRefresh(dp, currentBuild().parts);
    buildMobMenu(dp, graph);
    const wiring: Wiring = {
      graph,
      flags,
      switches,
      owned,
      adopted,
      latches,
      dp,
      needsTick,
      forwards,
      activateOf,
      deactivateOf,
      enterOf,
      rooms,
      dims,
      phaseOf: makePhaseAllocator(),
      ticks: new Map(),
    };
    // A root that is an area gets the same gating as a child area, so it doesn't need a wrapper
    // module.
    const tickChains = gateChains(graph, gated, switches, flags, () => true);
    if (plugins.length)
      dp.tick((asServer) => emitPluginTicks(dp, plugins, tickChains, asServer));
    if (wiring.needsTick(graph.root)) {
      dp.tick((asServer) => {
        if (rootIsArea) emitArea(wiring, graph.root, asServer);
        else wireTick(wiring, graph.root, asServer);
      });
    }

    consolidateTick(dp);

    return dp;
  }
}
