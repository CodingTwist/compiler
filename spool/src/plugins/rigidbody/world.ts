// Cube-vs-world contacts: each vertex inside a solid block becomes a contact on that block's face.
import { Block, Detect, Pos, math, and } from "@helix-mc/helix";
import type { FunctionContext, Score, ScoreVec3 } from "@helix-mc/helix";
import { VERTICES, type RigidState } from "./state";
import { prepareContact } from "./solve";
import type { RigidTuning } from "./tuning";

/** The block tag bodies pass through; everything else is solid. */
export const PASSTHROUGH = "rb/passthrough";

/**
 * Finds this tick's world contacts for the executing body, filling one slot per vertex.
 *
 * ponytail: vertex-into-block only. A block's corner poking into a cube face, or edge-on-edge,
 * is missed (SethBling's full SAT); add it if cubes visibly snag on block edges.
 */
export function collideWorld(state: RigidState, asBody: FunctionContext): void {
  const { pos } = state.body;
  state.count("hits").set(0);
  const halfEdges = [0, 1, 2].map((vertex) => state.vector(`h${vertex}`));
  halfExtents(state, halfEdges);

  for (let vertex = 0; vertex < VERTICES; vertex++) {
    const contact = state.contact(vertex);
    const [sx, sy, sz] = [vertex & 1, vertex & 2, vertex & 4].map((bit) => (bit ? 1 : -1));
    contact.hit.set(0);
    math`${pos} + ${sx} * ${halfEdges[0]} + ${sy} * ${halfEdges[1]} + ${sz} * ${halfEdges[2]}`.into(
      contact.point,
    );
    state.locator.moveTo(asBody, contact.point);
    asBody
      .execute()
      .at(state.locator.selector())
      .unlessBlock(Pos.here(), Block.tag(`${state.dp.name}:${PASSTHROUGH}`))
      .run(() => state.fn.detect[vertex].run());
  }
}

/** The cube's three half-edge vectors in world space: the rotation matrix's columns x half. */
export function halfExtents(state: RigidState, [h0, h1, h2]: ScoreVec3[]): void {
  const { half, qw } = state.body;
  const { x: qx, y: qy, z: qz } = state.body.qv;
  math`vec(1 - 2 * (${qy} * ${qy} + ${qz} * ${qz}), 2 * (${qx} * ${qy} + ${qz} * ${qw}), 2 * (${qx} * ${qz} - ${qy} * ${qw})) * ${half}`.into(
    h0,
  );
  math`vec(2 * (${qx} * ${qy} - ${qz} * ${qw}), 1 - 2 * (${qx} * ${qx} + ${qz} * ${qz}), 2 * (${qy} * ${qz} + ${qx} * ${qw})) * ${half}`.into(
    h1,
  );
  math`vec(2 * (${qx} * ${qz} + ${qy} * ${qw}), 2 * (${qy} * ${qz} - ${qx} * ${qw}), 1 - 2 * (${qx} * ${qx} + ${qy} * ${qy})) * ${half}`.into(
    h2,
  );
}

/** The six block faces: probe offset to the neighbour, and normal axis/sign. */
const FACES = [
  { off: [0, 1, 0], axis: 1, sign: 1 },
  { off: [0, -1, 0], axis: 1, sign: -1 },
  { off: [1, 0, 0], axis: 0, sign: 1 },
  { off: [-1, 0, 0], axis: 0, sign: -1 },
  { off: [0, 0, 1], axis: 2, sign: 1 },
  { off: [0, 0, -1], axis: 2, sign: -1 },
] as const;

/**
 * Builds `contact/detect_<i>`: picks the exit face for a vertex inside a solid block.
 *
 * Prefers open faces the body is moving into (so a cube landing near a ledge isn't shoved
 * sideways off it), then any open face, then straight up. Shallowest wins. Run as the body, at
 * the probe.
 */
export function defineDetect(state: RigidState, tuning: RigidTuning, vertex: number): void {
  const contact = state.contact(vertex);
  const open = Block.tag(`${state.dp.name}:${PASSTHROUGH}`);
  state.fn.detect[vertex].build((asBody) => {
    const frac = state.vector("frac");
    const depth = state.scalar("face_d");
    const best = contact.depth;
    // Distance from the block's low corner, 0 to 1.
    math`${contact.point} - vec(floor(${contact.point.x}), floor(${contact.point.y}), floor(${contact.point.z}))`.into(
      frac,
    );
    best.set(NONE);

    // Each face's pick is built once, since both passes below try every face.
    const pick = FACES.map((face, faceIndex) => {
      const ref = state.dp.createFunction(`contact/detect_${vertex}/face_${faceIndex}`);
      ref.build((asBody) => {
        const along: Score = frac.components[face.axis];
        if (face.sign > 0) math`1 - ${along}`.into(depth);
        else depth.assign(along);
        asBody.if(depth.lessThan(best), (asBodyCloser) => {
          best.assign(depth, asBodyCloser);
          contact.normal.components.forEach((component, axis) =>
            component.set(axis === face.axis ? face.sign : 0, asBodyCloser),
          );
        });
      });
      return ref;
    });
    const tryFaces = (asBody: FunctionContext, movingIn: boolean) => {
      FACES.forEach((face, faceIndex) => {
        const velocity = state.body.vel.components[face.axis];
        asBody.if(
          and(
            Detect.block(Pos.rel(...face.off), open),
            ...(movingIn
              ? [face.sign > 0 ? velocity.lessThan(0) : velocity.greaterThan(0)]
              : []),
          ),
          () => pick[faceIndex].run(),
        );
      });
    };
    tryFaces(asBody, true);
    asBody.if(best.equal(NONE), (asBodyNoHit) => tryFaces(asBodyNoHit, false));
    asBody.if(best.equal(NONE), (asBodyNoHit) => {
      math`1 - ${frac.y}`.into(best);
      contact.normal.components.forEach((component, axis) => component.set(axis === 1 ? 1 : 0, asBodyNoHit));
    });
    contact.hit.set(1);
    state.count("hits").add(1);
    prepareContact(state, tuning, asBody, vertex);
  });
}

/** Depth sentinel: deeper than any face, so no face is chosen yet. */
const NONE = 1.001;
