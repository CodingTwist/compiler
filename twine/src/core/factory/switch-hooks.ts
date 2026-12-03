// The `onDisable` / `onEnable` hooks a module switch runs, cascading to the modules below it.
import { Range } from "@helix-mc/helix";
import type {
  Datapack,
  FunctionContext,
  FunctionRef,
  Score,
} from "@helix-mc/helix";
import type { ModuleRef } from "../module.interface";
import type { ModuleSwitches } from "../flags";
import type { Graph } from "../graph";

/** Which way a switch is flipped. */
export type SwitchDir = "disable" | "enable";

/**
 * Builds a runner for each module's switch hooks: its own, then those of every module below it.
 *
 * Switching a parent off stops its children's ticks too, so their hooks must run with it (e.g. to
 * freeze a child's mobs). A child already off by its own switch is skipped, and so are a module's
 * hooks while a module above it is off, so each hook runs once per real change.
 */
export function switchHooks(
  dp: Datapack,
  graph: Graph,
  gated: Set<ModuleRef>,
  switches: ModuleSwitches,
): (asCaller: FunctionContext, ref: ModuleRef, dir: SwitchDir) => void {
  const one = Range.exactly(1);
  const off = (ref: ModuleRef) =>
    switches.score(graph.nodes.get(ref)!.meta.name);
  const parent = new Map<ModuleRef, ModuleRef>();
  // ponytail: a shared import follows its first parent's chain only, like gateRewards.
  for (const [ref, node] of graph.nodes)
    for (const child of node.children)
      if (!parent.has(child)) parent.set(child, ref);

  const made = new Map<string, FunctionRef | undefined>();
  const hookFn = (ref: ModuleRef, dir: SwitchDir): FunctionRef | undefined => {
    const key = `${dir}:${graph.nodes.get(ref)!.meta.name}`;
    if (made.has(key)) return made.get(key);
    const { instance, meta, children } = graph.nodes.get(ref)!;
    const own = dir === "disable" ? instance.onDisable : instance.onEnable;
    const kids = children.flatMap((child) => {
      const fn = hookFn(child, dir);
      return fn ? [{ child, fn }] : [];
    });
    let fn: FunctionRef | undefined;
    if (own || kids.length) {
      fn = dp.root.group("twine").createFunction(`${dir}/${meta.name}`);
      fn.build((asCaller) => {
        own?.call(instance, asCaller);
        for (const { child, fn: kid } of kids) {
          if (gated.has(child))
            asCaller
              .execute()
              .unlessScoreMatches(off(child), one)
              .run(() => kid.run());
          else kid.run();
        }
      });
    }
    made.set(key, fn);
    return fn;
  };

  return (asCaller, ref, dir) => {
    const fn = hookFn(ref, dir);
    if (!fn) return;
    const above: Score[] = [];
    for (let at = parent.get(ref); at; at = parent.get(at))
      if (gated.has(at)) above.push(off(at));
    if (!above.length) return fn.run();
    let ex = asCaller.execute();
    for (const score of above) ex = ex.unlessScoreMatches(score, one);
    ex.run(() => fn.run());
  };
}
