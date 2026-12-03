import { Attribute } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import { ZERO_GRAVITY, GRAVITY_MODIFIER_ID } from "./tuning";
import { releaseKick } from "./physics";
import type { PlayerMotion } from "../player_motion";
import { swingScratch } from "./state";
import type {
  Constants,
  GrappleSelectors,
  Scratch,
  StateRepository,
} from "./state";

interface ReleaseDeps {
  repo: StateRepository;
  consts: Constants;
  selectors: GrappleSelectors;
  motion: PlayerMotion;
  scratch: Scratch;
}

/**
 * Releases the rope: flings the player, removes the `grappling` tag, restores gravity, and
 * kills their anchor.
 */
export function createReleaseService(deps: ReleaseDeps) {
  const scratch = swingScratch(deps.scratch);

  return {
    /** Release the executing player. */
    release(asPlayer: FunctionContext): void {
      // Fling first, while the stored velocity is intact. `at @s` because `applyLocal`
      // needs the
      // player's position and rotation.
      asPlayer.atEntity(deps.selectors.self(), (asPlayerAtSelf) =>
        releaseKick(deps, scratch, asPlayerAtSelf),
      );

      deps.selectors.self().tags.remove("grappling");
      // Restore gravity if we zeroed it on attach (exact restore - it's a removable modifier).
      if (ZERO_GRAVITY) {
        asPlayer
          .attribute()
          .modifierRemove(
            deps.selectors.self(),
            Attribute.GRAVITY,
            GRAVITY_MODIFIER_ID,
          );
      }

      // Kill the anchor with this player's id. Removing the tag already stops the drive and
      // rope.
      const stopId = deps.scratch.scalar("stop_id");
      stopId.assign(deps.repo.id.score(deps.selectors.self()));
      deps.selectors
        .anchors()
        .forEach(
          (asAnchor) =>
            asAnchor.if(
              deps.repo.id.score(asAnchor.self).equal(stopId),
              (asOurs) => asOurs.self.kill(),
            ),
          { at: false },
        );
    },
  };
}

/** The release service - whatever {@link createReleaseService} returns. */
export type ReleaseService = ReturnType<typeof createReleaseService>;
