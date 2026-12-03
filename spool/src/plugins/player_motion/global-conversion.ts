// The cached world-to-local conversion at the end of `launch_global_xyz`.
import { Pos, Id, Range, ScoreVec3, math, Detect } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type { PlayerMotionInternals } from "./context";
import { VEC } from "./math";

/**
 * Tail of `launch_global_xyz`: reads reference vectors, reuses the cached result if nothing
 * changed, otherwise converts and launches. The large-vector branch returns fail.
 */
export function globalConversionTail(
  internals: PlayerMotionInternals,
  asPlayer: FunctionContext,
  method: number,
): void {
  const {
    marker,
    temp,
    fStoreRefVectors,
    fConvertToLocal,
    fUsePrevious,
    fLaunchMain,
    self,
    dummyScore,
    prevMethod,
    prevVecK,
    prevInput,
    prevLocal,
    input,
    work,
    largeGlobal,
  } = internals;

  // Magnitude-1 reference vectors (left/up/forward) via the dummy marker.
  asPlayer
    .execute()
    .as(marker())
    .in(Id("minecraft:overworld"))
    .positioned(Pos.exact(0, 0, 0))
    .run(() => fStoreRefVectors.run());

  // Combine the vec_k components into one score for the reuse comparison.
  const forwardRef = ScoreVec3.from((axis) =>
    dummyScore(`#vec_k.${axis}`),
  ).readStorage(temp, VEC.k, 10000, { ctx: asPlayer });
  const kCombined = dummyScore("#vec_k_combined");
  math`${forwardRef.x} + ${forwardRef.y} + ${forwardRef.z}`.into(
    kCombined,
    asPlayer,
  );

  // Reuse the previous local vector if the inputs and orientation match.
  asPlayer
    .execute()
    .ifScoreMatches(prevMethod.score(self()), new Range(method, method))
    .ifScore(prevVecK.score(self()), "=", dummyScore("#vec_k_combined"))
    .ifScore(prevInput.x, "=", input.x)
    .ifScore(prevInput.y, "=", input.y)
    .ifScore(prevInput.z, "=", input.z)
    .run((asPlayerUnchanged) =>
      asPlayerUnchanged.returnRun(() => fUsePrevious.run()),
    );

  prevVecK.score(self()).assign(dummyScore("#vec_k_combined"));
  prevMethod.score(self()).set(method);

  // Large-vector conversion needs macros; unsupported in this build.
  asPlayer.if(Detect.predicate(largeGlobal), (asPlayerLarge) =>
    asPlayerLarge.return_().fail(),
  );
  fConvertToLocal.run();

  prevInput.assign(input);
  prevLocal.assign(work);

  asPlayer.returnRun(() => fLaunchMain.run());
}
