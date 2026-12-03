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
const CART = { ref: "#cart", width: 64, height: 32 };
const CHEST = { ref: "#chest", width: 64, height: 64 };

/**
 * A cube's six faces as vanilla's ModelPart builds them: four corners, then the texture
 * rectangle, whose (u1, v0) lands on the first corner, (u0, v0) the second, and so on.
 */
function cubeFaces(
  cube: Cube,
): { corners: Vec[]; uv: [number, number, number, number] }[] {
  const [x0, y0, z0] = cube.from;
  const [width, height, depth] = cube.size;
  const [x1, y1, z1] = [x0 + width, y0 + height, z0 + depth];
  const [texU, texV] = cube.tex;
  const points: Vec[] = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  const at = (...indices: number[]) => indices.map((index) => points[index]);
  return [
    { corners: at(5, 4, 0, 1), uv: [texU + depth, texV, texU + depth + width, texV + depth] },
    { corners: at(2, 3, 7, 6), uv: [texU + depth + width, texV + depth, texU + depth + 2 * width, texV] },
    { corners: at(0, 4, 7, 3), uv: [texU, texV + depth, texU + depth, texV + depth + height] },
    { corners: at(1, 0, 3, 2), uv: [texU + depth, texV + depth, texU + depth + width, texV + depth + height] },
    {
      corners: at(5, 1, 2, 6),
      uv: [texU + depth + width, texV + depth, texU + 2 * depth + width, texV + depth + height],
    },
    {
      corners: at(4, 5, 6, 7),
      uv: [texU + 2 * depth + width, texV + depth, texU + 2 * depth + 2 * width, texV + depth + height],
    },
  ];
}

/** Where a block-model face puts texture (s, t) for a point, before any rotation. */
const FACE_ST: Record<Dir, (point: Vec) => [number, number]> = {
  down: ([x, , z]) => [x, -z],
  up: ([x, , z]) => [x, z],
  north: ([x, y]) => [-x, -y],
  south: ([x, y]) => [x, -y],
  west: ([, y, z]) => [z, -y],
  east: ([, y, z]) => [-z, -y],
};

const round = (value: number) => Math.round(value * 1000) / 1000;

/** One cube moved by `move` into block-model space as a model element. */
function element(cube: Cube, move: (point: Vec) => Vec, tex: typeof CART) {
  const faces = cubeFaces(cube).map((rect) => ({
    ...rect,
    corners: rect.corners.map(move),
  }));
  const all = faces.flatMap((rect) => rect.corners);
  const lo = [0, 1, 2].map((axis) => Math.min(...all.map((point) => point[axis]))) as Vec;
  const hi = [0, 1, 2].map((axis) => Math.max(...all.map((point) => point[axis]))) as Vec;
  const out: Record<string, unknown> = {};
  for (const rect of faces) {
    const axis = [0, 1, 2].find((candidate) =>
      rect.corners.every((point) => point[candidate] === rect.corners[0][candidate]),
    )!;
    const max = rect.corners[0][axis] === hi[axis];
    const dir = (["west", "down", "north"] as const)[axis];
    const face: Dir = max
      ? ({ west: "east", down: "up", north: "south" } as const)[dir]
      : dir;
    // The texture corners in order (u0,v0) (u1,v0) (u1,v1) (u0,v1), as ModelPart assigns them.
    const [u0, v0, u1, v1] = rect.uv;
    const want: [number, number][] = [
      [u1, v0],
      [u0, v0],
      [u0, v1],
      [u1, v1],
    ];
    // Face corners clockwise from top-left in the face's own (s, t) frame.
    const st = rect.corners.map(FACE_ST[face]);
    const order = [0, 1, 2, 3].sort((first, second) => {
      const quad = (corner: number) => {
        const [texS, texT] = st[corner];
        const left = texS === Math.min(...st.map((point) => point[0]));
        const top = texT === Math.min(...st.map((point) => point[1]));
        return top ? (left ? 0 : 1) : left ? 3 : 2;
      };
      return quad(first) - quad(second);
    });
    // With rotation `turn`, face corner (i + turn) shows texture corner i; pick the turn that fits.
    for (let turn = 0; turn < 4; turn++) {
      const tl = want[order[turn]];
      const tr = want[order[(turn + 1) % 4]];
      const bl = want[order[(turn + 3) % 4]];
      // Texture corners 0..3 run (u0,v0) (u1,v0) (u1,v1) (u0,v1), so u0/v0 is at face corner `turn`.
      if (tl[1] !== tr[1] || tl[0] !== bl[0]) continue;
      out[face] = {
        uv: [tl[0], tl[1], tr[0], bl[1]].map((coord, index) =>
          round((coord * 16) / (index % 2 ? tex.height : tex.width)),
        ),
        ...(turn ? { rotation: turn * 90 } : {}),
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
  (at: Vec, rx: number, ry: number, then: (point: Vec) => Vec) =>
  ([x, y, z]: Vec): Vec => {
    const snap = (value: number) => Math.round(value);
    [y, z] = [
      snap(y * Math.cos(rx) - z * Math.sin(rx)),
      snap(y * Math.sin(rx) + z * Math.cos(rx)),
    ];
    [x, z] = [
      snap(x * Math.cos(ry) + z * Math.sin(ry)),
      snap(-x * Math.sin(ry) + z * Math.cos(ry)),
    ];
    return then([x + at[0], y + at[1], z + at[2]]);
  };

const WALL: Cube = { from: [-8, -9, -1], size: [16, 8, 2], tex: [0, 0] };
const PI = Math.PI;

/** The minecart body, placed for a cart with this `DisplayOffset`. */
function bodyElements(offset: number) {
  const to = fromCart(offset);
  const part = (cube: Cube, at: Vec, rx: number, ry: number) =>
    element(cube, posed(at, rx, ry, to), CART);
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
