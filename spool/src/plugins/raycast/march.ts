import { Pos, Block, BLOCK_TAGS, Detect, and, not } from "@helix-mc/helix";
import type { Datapack, FunctionRef, Score } from "@helix-mc/helix";
import type { RaycastOptions } from "./index";

/** The default "keep going" block: the march steps forward while the cell ahead is air. */
const AIR = Block.tag(BLOCK_TAGS.AIR);

/**
 * Builds the raycast into `fn`: a loop that steps forward while the cell is `through`, steps
 * remain and `stopAt` isn't here, then runs `onReach` (returning its result) or `onHit`.
 */
export function buildMarcher(
  dp: Datapack,
  fn: FunctionRef,
  steps: Score,
  opts: RaycastOptions,
): void {
  const stepBlocks = opts.stepBlocks ?? 0.5;

  // Its own function so the exit can `return run` it and return its result.
  const reach = opts.stopAt
    ? dp.createFunction(`${opts.name}_reach`)
    : undefined;
  reach?.build((asCaller) => opts.onReach?.(asCaller));

  const open = and(
    Detect.block(Pos.here(), opts.through ?? AIR),
    steps.atLeast(1),
    ...(opts.stopAt ? [not(Detect.entity(opts.stopAt))] : []),
  );

  // `return run` so the loop's result is the ray's, for `execute if function <cast>`.
  fn.build((asCaller) =>
    asCaller.returnRun((asLoop) =>
      asLoop
        .while(open, () => void steps.remove(1), {
          advance: (chain) => chain.ahead(stepBlocks),
        })
        .else((asRayEnd) => {
          // Checked before the hit, so the target's own cell never counts as a block hit.
          if (reach)
            asRayEnd.if(Detect.entity(opts.stopAt!), (asRayEndAtTarget) =>
              asRayEndAtTarget.returnRun(() => reach.run()),
            );
          if (!opts.onHit) return;
          if (opts.hitOn)
            asRayEnd.if(
              Detect.block(Pos.here(), opts.hitOn),
              (asRayEndOnBlock) => opts.onHit!(asRayEndOnBlock),
            );
          else opts.onHit(asRayEnd);
        }),
    ),
  );
}
