// The two math functions player_motion emits: store reference vectors and convert to local axes.
import { Pos, ScoreVec3, StorageData, type Storage } from "@helix-mc/helix";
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
/** The three reference vectors (left, up, forward) in `temp` storage. */
export const refVectors = (temp: Storage) =>
  StorageData<{ vec_i: number[]; vec_j: number[]; vec_k: number[] }>(temp);

export function defineMath(internals: PlayerMotionInternals): void {
  const { self, temp, fStoreRefVectors, fConvertToLocal, work, dummyScore } = internals;

  // --- math/global/store_reference_vectors -------------------------
  fStoreRefVectors.build((asMarker) => {
    asMarker.allow("nbt-read", "no command gives a rotation's local axes; runs once per launch");
    const vec = refVectors(temp);
    self().pos.set(Pos.local(1, 0, 0));
    vec.vec_i.set(self().pos.list);
    self().pos.set(Pos.local(0, 1, 0));
    vec.vec_j.set(self().pos.list);
    self().pos.set(Pos.local(0, 0, 1));
    vec.vec_k.set(self().pos.list);
    self().pos.set(Pos.exact(0, 0, 0), { rotation: Pos.exact(0, 0) });
  });

  // --- math/global/convert_to_local (no-tp approximation) ----------
  fConvertToLocal.build(() => {
    // Save the world vector, because the work slots receive the result.
    const world = ScoreVec3.from((axis) => dummyScore(`#_${axis}`)).assign(work);
    const ref = (name: "i" | "j" | "k") =>
      ScoreVec3.from((axis) => dummyScore(`#vec_${name}.${axis}`)).set(
        refVectors(temp)[`vec_${name}`],
        { scale: 100000 },
      );

    // local = (world·i, world·j, world·k) / 100000
    ref("i").dot(world, work.x);
    ref("j").dot(world, work.y);
    ref("k").dot(world, work.z);
    work.divide(100000);
  });
}
