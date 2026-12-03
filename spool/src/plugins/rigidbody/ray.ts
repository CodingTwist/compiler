// Rays against bodies: where a look or a shot first meets a cube.
import { and, math } from "@helix-mc/helix";
import type { FunctionContext, ScoreVec3 } from "@helix-mc/helix";
import type { Ray } from "../raycast";
import { type RigidState } from "./state";
import { halfExtents } from "./world";

/** No hit: further than any range, in blocks. */
const MISS = 1e6;

const rayOf = (state: RigidState): Ray => ({
  origin: state.vector("ray_o"),
  dir: state.vector("ray_d"),
});

/**
 * Runs `onHit` as the nearest body the ray meets within `range` blocks, with the hit point
 * in `point`. `dp.lookRay()` gives a ray along a player's view.
 */
export function raycast(
  state: RigidState,
  asCaller: FunctionContext,
  ray: Ray,
  range: number,
  onHit: (asHit: FunctionContext, point: ScoreVec3) => void,
): void {
  const { origin, dir } = rayOf(state);
  // Copied into scratch so the one `ray` function serves every caller's ray.
  origin.assign(ray.origin, asCaller);
  dir.assign(ray.dir, asCaller);
  const best = state.scalar("ray_best");
  best.set(range);
  state.bodies().forEach(() => state.fn.ray.run(), { at: false });
  state.bodies().forEach(
    (asBody) =>
      asBody.if(state.body.ray.equal(best), (asNearest) => {
        const point = state.vector("ray_hit");
        math`${origin} + ${dir} * ${best}`.into(point, asNearest);
        onHit(asNearest, point);
      }),
    { at: false },
  );
}

/**
 * Builds `ray`: the slab test in the executing body's own frame. Writes the entry distance
 * to its `rb.ray` score, or {@link MISS}, and lowers `#ray_best` on a nearer hit.
 */
export function defineRay(state: RigidState): void {
  const { pos, half, ray } = state.body;
  state.fn.ray.build((asBody) => {
    const { origin, dir } = rayOf(state);
    const halfEdges = [0, 1, 2].map((axis) => state.vector(`h${axis}`));
    halfExtents(state, halfEdges);
    const rel = state.vector("ray_rel");
    const lo = [0, 1, 2].map((axis) => state.scalar(`ray_lo${axis}`));
    const ld = [0, 1, 2].map((axis) => state.scalar(`ray_ld${axis}`));
    math`${origin} - ${pos}`.into(rel);
    for (let axis = 0; axis < 3; axis++) {
      math`${rel} · ${halfEdges[axis]} / ${half}`.into(lo[axis]);
      math`${dir} · ${halfEdges[axis]} / ${half}`.into(ld[axis]);
      // A zero would divide by zero; 0.001 is a twentieth of a degree off parallel.
      asBody.if(ld[axis].equal(0), (asBodyParallel) =>
        ld[axis].set(0.001, asBodyParallel),
      );
    }
    const slab = (axis: number, near: boolean) => {
      const [toLow, toHigh] = [
        math`(-${half} - ${lo[axis]}) / ${ld[axis]}`,
        math`(${half} - ${lo[axis]}) / ${ld[axis]}`,
      ];
      return near
        ? math`min(${toLow}, ${toHigh})`
        : math`max(${toLow}, ${toHigh})`;
    };
    const enter = state.scalar("ray_in");
    const exit = state.scalar("ray_out");
    math`max(max(${slab(0, true)}, ${slab(1, true)}), ${slab(2, true)})`.into(
      enter,
    );
    math`min(min(${slab(0, false)}, ${slab(1, false)}), ${slab(2, false)})`.into(
      exit,
    );
    ray.set(MISS);
    const best = state.scalar("ray_best");
    asBody.if(and(enter.lessThan(exit), exit.greaterThan(0)), (asBodyHit) => {
      math`max(${enter}, 0)`.into(ray, asBodyHit);
      asBodyHit.if(ray.lessThan(best), (asBodyNearer) =>
        best.assign(ray, asBodyNearer),
      );
    });
  });
}
