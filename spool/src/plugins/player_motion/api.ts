import { Pos, Range } from "@helix-mc/helix";
import type { PlayerMotionInternals } from "./context";
import { globalConversionTail } from "./global-conversion";

/**
 * The public entry points `launch_local_xyz` and `launch_global_xyz`, reading
 * `$x/$y/$z player_motion.api.launch`. Unsupported macro branches `return fail`.
 */
export function defineApi(internals: PlayerMotionInternals): void {
  const { self, fLaunchMain, fPolarGlobal, dummyScore, input, work } = internals;
  const { fLaunchLocal, fLaunchGlobal } = internals;

  // --- launch_global_xyz ------------------------------------------------
  fLaunchGlobal.build((asPlayer) => {
    asPlayer
      .execute()
      .ifScoreMatches(input.x, new Range(0, 0))
      .ifScoreMatches(input.y, new Range(0, 0))
      .ifScoreMatches(input.z, new Range(0, 0))
      .run((asPlayerStill) => asPlayerStill.return_(0));

    work.assign(input);

    // Looking straight up is a degenerate rotation - handle with the polar path.
    asPlayer
      .execute()
      .ifEntity(self().xRotation(new Range(-90, -90)))
      .run((asPlayerLookingUp) => asPlayerLookingUp.returnRun(() => fPolarGlobal.run()));

    globalConversionTail(internals, asPlayer, 0);
  });

  // --- launch_local_xyz -------------------------------------------------
  fLaunchLocal.build((asPlayer) => {
    asPlayer
      .execute()
      .ifScoreMatches(input.x, new Range(0, 0))
      .ifScoreMatches(input.y, new Range(0, 0))
      .ifScoreMatches(input.z, new Range(0, 0))
      .run((asPlayerStill) => asPlayerStill.return_(0));

    work.assign(input);

    // Detect whether the viewport angle equals the position/rotation context.
    dummyScore("#equal_context").set(0);
    asPlayer
      .execute()
      .positioned(Pos.local(0, 0, 1))
      .rotatedAs(self())
      .positioned(Pos.local(0, 0, -1))
      .ifEntity(self().distance(new Range(undefined, 0.00001)))
      .run(() => dummyScore("#equal_context").set(1));

    // Common fast path: context matches and not looking straight up - launch directly.
    asPlayer
      .execute()
      .ifScoreMatches(dummyScore("#equal_context"), new Range(1, 1))
      .unlessEntity(self().xRotation(new Range(-90, -90)))
      .run((asPlayerAligned) => asPlayerAligned.returnRun(() => fLaunchMain.run()));

    // Polar-local and mismatched-context rotation both need macros: unsupported here.
    asPlayer.return_().fail();
  });
}
