import { Pos, EntityAnchor } from "@helix-mc/helix";
import { DEBUG } from "./tuning";
import type { RaycastRef } from "../raycast";
import type { AttachService } from "./attach.service";
import type { SwingService } from "./swing.service";
import type { ReleaseService } from "./release.service";
import type { GrappleFunctions, GrappleSelectors } from "./state";

interface ControllerDeps {
  fn: GrappleFunctions;
  selectors: GrappleSelectors;
  ray: RaycastRef;
  attach: AttachService;
  swing: SwingService;
  release: ReleaseService;
}

/**
 * The plugin's entry functions, each delegating to a service:
 *
 * - `start` (public): fire the web and latch on a hit.
 * - `tick` (tick): drive every grappling player.
 * - `stop` (public): release the executing player.
 */
export function defineController(deps: ControllerDeps): void {
  // start, run as and at the player: cast from the eyes, latch on a hit, else
  // report a miss.
  deps.fn.start.build((asPlayer) => {
    // Root the web at the eye position and fire the ray (seeds its reach + marches).
    asPlayer
      .execute()
      .at(deps.selectors.self())
      .anchored(EntityAnchor.EYES)
      .positioned(Pos.local(0, 0, 0))
      .run((asPlayerEyes) => deps.ray.fire(asPlayerEyes));

    // Only latch if the ray placed an anchor, so no stale rope length carries over.
    asPlayer
      .execute()
      .ifEntity(deps.selectors.freshAnchor())
      .run((asPlayerHooked) => deps.attach.latch(asPlayerHooked));

    if (DEBUG) {
      asPlayer
        .execute()
        .unlessEntity(deps.selectors.freshAnchor())
        .run(() => deps.selectors.self().sendMessage("[grapple] nothing to grab"));
    }
  });

  // tick - fan the drive out over every grappling player.
  deps.fn.tick.build((asServer) => deps.swing.driveAll(asServer));

  // stop - release the executing player.
  deps.fn.stop.build((asPlayer) => deps.release.release(asPlayer));
}
