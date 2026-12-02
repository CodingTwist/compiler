// Functions a module owns and other modules call, without writing its path out.
import type { Datapack, FunctionRef } from "@helix-mc/helix";
import { getModuleMetadata, isConfiguredModule } from "./module.decorator";
import type { ModuleRef } from "./module.interface";

const paths = new WeakMap<Datapack, Map<ModuleRef, string>>();

/** Records each module's folder for {@link moduleFn}, which only has the pack. */
export function setModulePaths(
  dp: Datapack,
  map: Map<ModuleRef, string>,
): void {
  paths.set(dp.root, map);
}

/**
 * A handle to the function `<owner's folder>/<name>`: the owner builds it, any module calls it.
 *
 *   export const lightCampfire = moduleFn(CampfireModule, "light");
 *   lightCampfire(dp).build(...);          // in CampfireModule.register
 *   lightCampfire(dp).run();               // anywhere else
 *
 * Every call returns the same function, created on first use, so module order doesn't matter.
 */
export function moduleFn(
  owner: ModuleRef,
  name: string,
  opts?: { public?: boolean },
): (dp: Datapack) => FunctionRef {
  return (dp) => {
    const module = modulePath(dp, owner);
    const group = dp.root.group(module);
    if (!opts?.public) return group.getOrCreateFunction(name);
    return dp.root.functionRef(`${module}/${name}`) ?? group.public(name);
  };
}

/** `owner`'s folder in `dp`: nested under its parent's when one module imports it. */
export function modulePath(dp: Datapack, owner: ModuleRef): string {
  return (
    paths.get(dp.root)?.get(owner) ??
    (isConfiguredModule(owner)
      ? owner.metadata.name
      : getModuleMetadata(owner).name)
  );
}
