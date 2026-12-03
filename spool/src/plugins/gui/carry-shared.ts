import { Objective, Predicate } from "@helix-mc/helix";
import type { Datapack, PredicateRef } from "@helix-mc/helix";

const owners = new WeakMap<Datapack, Objective>();
const sneakings = new WeakMap<Datapack, PredicateRef>();

/** The pack's `gui.owner` objective: each player's id, and on each cart the id of its player. */
export function ownerObjective(dp: Datapack): Objective {
  let owner = owners.get(dp.root);
  if (!owner) {
    owners.set(dp.root, (owner = new Objective("gui.owner")));
    const objective = owner;
    dp.root
      .plugin("gui")
      .createFunction("carry_init", "load")
      .build(() => {
        objective.init();
      });
  }
  return owner;
}

/** The pack's one `is_sneaking` predicate. */
export function sneakingPredicate(dp: Datapack): PredicateRef {
  let ref = sneakings.get(dp.root);
  if (!ref)
    sneakings.set(
      dp.root,
      (ref = dp.root.predicate(
        "zzz/sneaking",
        Predicate.entity({ flags: { is_sneaking: true } }),
      )),
    );
  return ref;
}
