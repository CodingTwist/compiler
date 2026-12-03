import { Attribute } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import { DEBUG, ZERO_GRAVITY, GRAVITY_MODIFIER_ID } from "./tuning";
import { fixRopeLength } from "./physics";
import { swingScratch } from "./state";
import type {
  Constants,
  GrappleSelectors,
  Scratch,
  StateRepository,
} from "./state";

interface AttachDeps {
  repo: StateRepository;
  consts: Constants;
  selectors: GrappleSelectors;
  scratch: Scratch;
}

/**
 * Latches a player onto a freshly placed anchor.
 *
 * Only runs if the anchor exists, so a missed raycast leaves no stale rope. Fixes the rope
 * length,
 * gives the player and anchor a shared id, and tags the player `grappling`.
 */
export function createAttachService(deps: AttachDeps) {
  const scratch = swingScratch(deps.scratch);

  return {
    /** Latches the executing player onto the fresh anchor. Run as and at the player. */
    latch(asPlayer: FunctionContext): void {
      // Fix the swing radius = current distance^2 to the anchor, seeding prev-pos.
      deps.repo.readPos(asPlayer, deps.selectors.self(), scratch.pos);
      fixRopeLength(deps, scratch);

      // Stamp a fresh shared id on the player and its anchor.
      deps.consts.nextId.add(1);
      deps.repo.id.score(deps.selectors.self()).assign(deps.consts.nextId);
      deps.selectors
        .freshAnchor()
        .forEach(
          (asAnchor) =>
            deps.repo.id
              .score(asAnchor.self)
              .assign(deps.consts.nextId, asAnchor),
          { at: false },
        );

      // Tag the player, then clear the temporary summon tag. The swing service draws the
      // rope.
      deps.selectors.self().tags.add("grappling");
      // Zero gravity while swinging (removed in `stop`). See `tuning.ts`.
      if (ZERO_GRAVITY) {
        asPlayer
          .attribute()
          .modifierAddAddMultipliedTotal(
            deps.selectors.self(),
            Attribute.GRAVITY,
            GRAVITY_MODIFIER_ID,
            -1,
          );
      }
      deps.selectors.freshAnchor().tags.remove("grapple._new");

      if (DEBUG) {
        deps.selectors
          .self()
          .sendMessage("[grapple] hooked - swinging (watch the action bar)");
      }
    },
  };
}

/** The attach (latch) service - whatever {@link createAttachService} returns. */
export type AttachService = ReturnType<typeof createAttachService>;
