// Functions a module owns and other modules call, without writing its path out.
import type { Datapack, FunctionRef } from "helix";
import { getModuleMetadata, isConfiguredModule } from "./module.decorator";
import type { ModuleRef } from "./module.interface";

/**
 * A handle to the function `<owner>/<name>`: the owner builds it, any module calls it.
 *
 *   export const lightCampfire = moduleFn(CampfireModule, "light");
 *   lightCampfire(dp).build(...);          // in CampfireModule.register
 *   ctx.call(lightCampfire(dp));           // anywhere else
 *
 * Every call returns the same function, created on first use, so module order doesn't matter.
 */
export function moduleFn(owner: ModuleRef, name: string, opts?: { public?: boolean }): (dp: Datapack) => FunctionRef {
  return (dp) => {
    const module = isConfiguredModule(owner) ? owner.metadata.name : getModuleMetadata(owner).name;
    const group = dp.root.group(module);
    if (!opts?.public) return group.getOrCreateFunction(name);
    return dp.root.functionRef(`${module}/${name}`) ?? group.public(name);
  };
}
