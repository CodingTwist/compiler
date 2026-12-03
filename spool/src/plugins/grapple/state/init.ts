// `grapple/init`: creates objectives and seeds constants.
import type { GrappleFunctions } from "./functions";
import type { Scratch } from "./scratch";
import type { Constants } from "./constants";
import type { StateRepository } from "./repository";

interface InitDeps {
  fn: GrappleFunctions;
  scratch: Scratch;
  repo: StateRepository;
  consts: Constants;
}

/** `grapple/init` (load): creates objectives and seeds constants from `tuning.ts`. */
export function defineInit(deps: InitDeps): void {
  deps.fn.init.build((asServer) => {
    const objectives = [
      deps.scratch.work,
      deps.consts.objective,
      ...deps.repo.objectives,
    ];
    for (const objective of objectives) objective.init();

    for (const [score, value] of deps.consts.seeds) score.set(value);

    // Only seed the id counter if unset; reloads must not reset live anchors' ids.
    asServer
      .execute()
      .unlessScore(deps.consts.nextId, "=", deps.consts.nextId)
      .run(() => deps.consts.nextId.set(0));
  });
}
