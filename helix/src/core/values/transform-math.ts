// Build-time vector and quaternion maths: interpolation, and rotation for display models.
//
// Display entities don't inherit transforms, so a model is rotated per member:
// position `pivot + rotate(offset - pivot, q)`, orientation `q`. Runtime equivalents are
// `Fixed`/`ScoreVec3`.

/** A 3-component vector (translation / scale / offset). */
export type Vec3 = [number, number, number];
/** A quaternion `[x, y, z, w]` (Minecraft's left/right rotation form). */
export type Quat = [number, number, number, number];

export type Axis = "x" | "y" | "z";

const DEG2RAD = Math.PI / 180;

/** Round to 6 dp for stable, readable output, normalising `-0` to `0`. */
export function round6(value: number): number {
  const rounded = Math.round(value * 1e6) / 1e6;
  return rounded === 0 ? 0 : rounded;
}

/** Linear interpolate two numbers: `from` at `amount=0`, `to` at `amount=1`. */
export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/** Component-wise linear interpolate two 3-vectors. */
export function lerpVec3(from: Vec3, to: Vec3, amount: number): Vec3 {
  return [lerp(from[0], to[0], amount), lerp(from[1], to[1], amount), lerp(from[2], to[2], amount)];
}

/** Adds two 3-vectors. */
export function addVec3(left: Vec3, right: Vec3): Vec3 {
  return [left[0] + right[0], left[1] + right[1], left[2] + right[2]];
}

/** Subtracts `right` from `left`. */
export function subVec3(left: Vec3, right: Vec3): Vec3 {
  return [left[0] - right[0], left[1] - right[1], left[2] - right[2]];
}

/** Axis-angle (degrees) to a unit quaternion `[x, y, z, w]`. */
export function quat(axis: Axis, angleDeg: number): Quat {
  const half = angleDeg * DEG2RAD * 0.5;
  const sine = Math.sin(half);
  const cosine = Math.cos(half);
  switch (axis) {
    case "x":
      return [sine, 0, 0, cosine];
    case "y":
      return [0, sine, 0, cosine];
    case "z":
      return [0, 0, sine, cosine];
  }
}

/** Composes rotations: `inner` first, then `outer`. */
export function mulQuat(outer: Quat, inner: Quat): Quat {
  const [ax, ay, az, aw] = outer;
  const [bx, by, bz, bw] = inner;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function cross(left: Vec3, right: Vec3): Vec3 {
  return [
    left[1] * right[2] - left[2] * right[1],
    left[2] * right[0] - left[0] * right[2],
    left[0] * right[1] - left[1] * right[0],
  ];
}

function normalize(vec: Vec3): Vec3 {
  const len = Math.hypot(vec[0], vec[1], vec[2]);
  if (len === 0) throw new Error("Cannot normalise a zero-length direction.");
  return [vec[0] / len, vec[1] / len, vec[2] / len];
}

/**
 * The shortest rotation from direction `from` to `to`. Neither may be zero.
 * Opposite directions have no unique answer, so a perpendicular axis is picked.
 */
export function quatFromTo(from: Vec3, to: Vec3): Quat {
  const fromDir = normalize(from);
  const toDir = normalize(to);
  const dot = fromDir[0] * toDir[0] + fromDir[1] * toDir[1] + fromDir[2] * toDir[2];
  if (dot > 1 - 1e-6) return [0, 0, 0, 1];
  if (dot < -1 + 1e-6) {
    // Cross with the principal axis `fromDir` is least aligned with, which can't be parallel.
    const least: Vec3 =
      Math.abs(fromDir[0]) <= Math.abs(fromDir[1]) && Math.abs(fromDir[0]) <= Math.abs(fromDir[2])
        ? [1, 0, 0]
        : Math.abs(fromDir[1]) <= Math.abs(fromDir[2])
          ? [0, 1, 0]
          : [0, 0, 1];
    const [x, y, z] = normalize(cross(fromDir, least));
    return [x, y, z, 0];
  }
  const [x, y, z] = cross(fromDir, toDir);
  const real = 1 + dot;
  const len = Math.hypot(x, y, z, real);
  return [x / len, y / len, z / len, real / len];
}

/** Rotate a vector by a quaternion: `v' = v + 2w(uxv) + 2ux(uxv)`, `u = q.xyz`. */
export function rotateVec(vec: Vec3, rotation: Quat): Vec3 {
  const axis: Vec3 = [rotation[0], rotation[1], rotation[2]];
  const real = rotation[3];
  const axisCross = cross(axis, vec);
  const t2: Vec3 = [2 * axisCross[0], 2 * axisCross[1], 2 * axisCross[2]];
  const uxt = cross(axis, t2);
  return [
    vec[0] + real * t2[0] + uxt[0],
    vec[1] + real * t2[1] + uxt[1],
    vec[2] + real * t2[2] + uxt[2],
  ];
}

/** World position of a member at local `offset` after rotating about `pivot`. */
export function rotateAboutPivot(offset: Vec3, pivot: Vec3, rotation: Quat): Vec3 {
  return addVec3(pivot, rotateVec(subVec3(offset, pivot), rotation));
}
