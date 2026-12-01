// Block models that draw a minecart's body (and a chest) as its display block.
import { Model } from "@helix-mc/helix";

type Vec = [number, number, number];
type Dir = "down" | "up" | "north" | "south" | "west" | "east";

/** A vanilla model cube: its corner and size in pixels, and where its texture starts. */
interface Cube {
  from: Vec;
  size: Vec;
  tex: [number, number];
}

/** Vanilla's 64x32 minecart texture, and the 64x64 chest one. */
const CART = { ref: "#cart", w: 64, h: 32 };
const CHEST = { ref: "#chest", w: 64, h: 64 };

/**
 * A cube's six faces as vanilla's ModelPart builds them: four corners, then the texture
 * rectangle, whose (u1, v0) lands on the first corner, (u0, v0) the second, and so on.
 */
function cubeFaces(
  c: Cube,
): { corners: Vec[]; uv: [number, number, number, number] }[] {
  const [x0, y0, z0] = c.from;
  const [w, h, d] = c.size;
  const [x1, y1, z1] = [x0 + w, y0 + h, z0 + d];
  const [u, v] = c.tex;
  const p: Vec[] = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  const at = (...i: number[]) => i.map((n) => p[n]);
  return [
    { corners: at(5, 4, 0, 1), uv: [u + d, v, u + d + w, v + d] },
    { corners: at(2, 3, 7, 6), uv: [u + d + w, v + d, u + d + 2 * w, v] },
    { corners: at(0, 4, 7, 3), uv: [u, v + d, u + d, v + d + h] },
    { corners: at(1, 0, 3, 2), uv: [u + d, v + d, u + d + w, v + d + h] },
    {
      corners: at(5, 1, 2, 6),
      uv: [u + d + w, v + d, u + 2 * d + w, v + d + h],
    },
    {
      corners: at(4, 5, 6, 7),
      uv: [u + 2 * d + w, v + d, u + 2 * d + 2 * w, v + d + h],
    },
  ];
}

/** Where a block-model face puts texture (s, t) for a point, before any rotation. */
const FACE_ST: Record<Dir, (q: Vec) => [number, number]> = {
  down: ([x, , z]) => [x, -z],
  up: ([x, , z]) => [x, z],
  north: ([x, y]) => [-x, -y],
  south: ([x, y]) => [x, -y],
  west: ([, y, z]) => [z, -y],
  east: ([, y, z]) => [-z, -y],
};

const round = (n: number) => Math.round(n * 1000) / 1000;

/** One cube moved by `move` into block-model space as a model element. */
function element(c: Cube, move: (q: Vec) => Vec, tex: typeof CART) {
  const faces = cubeFaces(c).map((f) => ({
    ...f,
    corners: f.corners.map(move),
  }));
  const all = faces.flatMap((f) => f.corners);
  const lo = [0, 1, 2].map((i) => Math.min(...all.map((q) => q[i]))) as Vec;
  const hi = [0, 1, 2].map((i) => Math.max(...all.map((q) => q[i]))) as Vec;
  const out: Record<string, unknown> = {};
  for (const f of faces) {
    const axis = [0, 1, 2].find((i) =>
      f.corners.every((q) => q[i] === f.corners[0][i]),
    )!;
    const max = f.corners[0][axis] === hi[axis];
    const dir = (["west", "down", "north"] as const)[axis];
    const face: Dir = max
      ? ({ west: "east", down: "up", north: "south" } as const)[dir]
      : dir;
    // The texture corners in order (u0,v0) (u1,v0) (u1,v1) (u0,v1), as ModelPart assigns them.
    const [u0, v0, u1, v1] = f.uv;
    const want: [number, number][] = [
      [u1, v0],
      [u0, v0],
      [u0, v1],
      [u1, v1],
    ];
    // Face corners clockwise from top-left in the face's own (s, t) frame.
    const st = f.corners.map(FACE_ST[face]);
    const order = [0, 1, 2, 3].sort((a, b) => {
      const quad = (i: number) => {
        const [s, t] = st[i];
        const left = s === Math.min(...st.map((p) => p[0]));
        const top = t === Math.min(...st.map((p) => p[1]));
        return top ? (left ? 0 : 1) : left ? 3 : 2;
      };
      return quad(a) - quad(b);
    });
    // With rotation r, face corner (i + r) shows texture corner i; pick the r that fits.
    for (let r = 0; r < 4; r++) {
      const tl = want[order[r]];
      const tr = want[order[(r + 1) % 4]];
      const bl = want[order[(r + 3) % 4]];
      // Texture corners 0..3 run (u0,v0) (u1,v0) (u1,v1) (u0,v1), so u0/v0 is at face corner r.
      if (tl[1] !== tr[1] || tl[0] !== bl[0]) continue;
      out[face] = {
        uv: [tl[0], tl[1], tr[0], bl[1]].map((n, i) =>
          round((n * 16) / (i % 2 ? tex.h : tex.w)),
        ),
        ...(r ? { rotation: r * 90 } : {}),
        texture: tex.ref,
      };
      break;
    }
  }
  return { from: lo.map(round), to: hi.map(round), faces: out };
}

/**
 * From the minecart model's space to its display block's, for a cart whose `DisplayOffset`
 * is `offset`: the renderer flips the body and draws the block at 3/4 scale, turned 90 deg.
 */
const fromCart =
  (offset: number) =>
  ([x, y, z]: Vec): Vec => [
    8 - (4 / 3) * z,
    -(4 / 3) * y - (offset - 8),
    8 - (4 / 3) * x,
  ];

/** Turns a part's cube by `rot` (x, y radians) and moves it to `at`, as ModelPart does. */
const posed =
  (at: Vec, rx: number, ry: number, then: (q: Vec) => Vec) =>
  ([x, y, z]: Vec): Vec => {
    const r = (n: number) => Math.round(n);
    [y, z] = [
      r(y * Math.cos(rx) - z * Math.sin(rx)),
      r(y * Math.sin(rx) + z * Math.cos(rx)),
    ];
    [x, z] = [
      r(x * Math.cos(ry) + z * Math.sin(ry)),
      r(-x * Math.sin(ry) + z * Math.cos(ry)),
    ];
    return then([x + at[0], y + at[1], z + at[2]]);
  };

const WALL: Cube = { from: [-8, -9, -1], size: [16, 8, 2], tex: [0, 0] };
const PI = Math.PI;

/** The minecart body, placed for a cart with this `DisplayOffset`. */
function bodyElements(offset: number) {
  const to = fromCart(offset);
  const part = (c: Cube, at: Vec, rx: number, ry: number) =>
    element(c, posed(at, rx, ry, to), CART);
  return [
    part(
      { from: [-10, -8, -1], size: [20, 16, 2], tex: [0, 10] },
      [0, 4, 0],
      PI / 2,
      0,
    ),
    part(WALL, [-9, 4, 0], 0, (3 * PI) / 2),
    part(WALL, [9, 4, 0], 0, PI / 2),
    part(WALL, [0, 4, -7], 0, PI),
    part(WALL, [0, 4, 7], 0, 0),
  ];
}

/** A chest facing north, as vanilla draws a chest minecart's chest. */
function chestElements() {
  // The chest model faces south; facing north turns it half way round the block's centre.
  const north = ([x, y, z]: Vec): Vec => [16 - x, y, 16 - z];
  const lid = posed([0, 9, 1], 0, 0, north);
  return [
    element(
      { from: [1, 0, 1], size: [14, 10, 14], tex: [0, 19] },
      north,
      CHEST,
    ),
    element({ from: [1, 0, 0], size: [14, 5, 14], tex: [0, 0] }, lid, CHEST),
    element({ from: [7, -2, 14], size: [2, 4, 1], tex: [0, 0] }, lid, CHEST),
  ];
}

/**
 * The body model for a cart with this `DisplayOffset`; `chest` adds the chest.
 * Reads the body texture from `<ns>:block/minecart`.
 */
export function cartModel(ns: string, offset: number, chest = false): Model {
  return new Model().raw({
    textures: {
      particle: "minecraft:block/iron_block",
      cart: `${ns}:block/minecart`,
      ...(chest ? { chest: "minecraft:entity/chest/normal" } : {}),
    },
    elements: [...bodyElements(offset), ...(chest ? chestElements() : [])],
  });
}
