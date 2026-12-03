// The two math functions player_motion emits: store reference vectors and convert to local axes.
import { Pos, NbtPath, ScoreVec3 } from "@helix-mc/helix";
import type { PlayerMotionInternals } from "./context";

/**
 * Converts a world-axis vector to the player's local axes, since the impulse only pushes
 * along local axes.
 *
 * `store_reference_vectors`: teleport one unit along each local axis and read the world
 * position, giving vectors i (left), j (up), k (forward).
 *
 * `convert_to_local`: dot the world vector with i, j and k. Reference vectors are scaled by
 * 100000 because scores are integers.
 */
/** The three reference vectors in `temp` storage. */
export const VEC = {
  i: NbtPath("vec_i"),
  j: NbtPath("vec_j"),
  k: NbtPath("vec_k"),
} as const;

/** The entity position the reference vectors are read off. */
const POS = NbtPath("Pos");

export function defineMath(internals: PlayerMotionInternals): void {
  const { self, temp, fStoreRefVectors, fConvertToLocal, work, dummyScore } = internals;

  // --- math/global/store_reference_vectors -------------------------
  fStoreRefVectors.build((asMarker) => {
    self().pos.set(Pos.local(1, 0, 0));
    asMarker.storage(temp).set(VEC.i, self().data.at(POS));
    self().pos.set(Pos.local(0, 1, 0));
    asMarker.storage(temp).set(VEC.j, self().data.at(POS));
    self().pos.set(Pos.local(0, 0, 1));
    asMarker.storage(temp).set(VEC.k, self().data.at(POS));
    self().pos.set(Pos.exact(0, 0, 0), { rotation: Pos.exact(0, 0) });
  });

  // --- math/global/convert_to_local (no-tp approximation) ----------
  fConvertToLocal.build(() => {
    // Save the world vector, because the work slots receive the result.
    const world = ScoreVec3.from((axis) => dummyScore(`#_${axis}`)).assign(work);
    const ref = (name: keyof typeof VEC) =>
      ScoreVec3.from((axis) => dummyScore(`#vec_${name}.${axis}`)).readStorage(
        temp,
        VEC[name],
        100000,
      );

    // local = (world·i, world·j, world·k) / 100000
    ref("i").dot(world, work.x);
    ref("j").dot(world, work.y);
    ref("k").dot(world, work.z);
    work.divide(100000);
  });
}
