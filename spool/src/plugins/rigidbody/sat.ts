// Body-body contacts by separating axes: the face axis with the least overlap gives the normal,
// and vertices of either box that sit against the other along it become contacts.
import { and, math } from "@helix-mc/helix";
import type {
  Condition,
  FunctionContext,
  FunctionRef,
  Score,
  ScoreVec3,
} from "@helix-mc/helix";
import { VERTICES, type RigidState } from "./state";
import type { RigidTuning } from "./tuning";

/** An oriented box in scratch: centre and half-edge vectors, and the half edge length. */
interface Box {
  readonly centre: ScoreVec3;
  readonly axes: readonly ScoreVec3[];
  readonly half: Score;
  /** First contact slot holding this box's vertices. */
  readonly slots: number;
}

/** The body being stepped; its axes are the ones world collision computed. */
export const ownBox = (state: RigidState): Box => ({
  centre: state.vector("a.p"),
  axes: [0, 1, 2].map((face) => state.vector(`h${face}`)),
  half: state.scalar("a.half"),
  slots: VERTICES,
});

/** The other body of the pair, copied into scratch. */
export const otherBox = (state: RigidState): Box => ({
  centre: state.other.pos,
  axes: state.other.axes,
  half: state.other.half,
  slots: 2 * VERTICES,
});

/** Axis `satAxis`: the other body's face axes are 0-2, this body's 3-5. */
const axisOf = (state: RigidState, satAxis: number) => {
  const [ref, inc] =
    satAxis < 3 ? [otherBox(state), ownBox(state)] : [ownBox(state), otherBox(state)];
  // `dot` is a centre offset times a half edge, so it's in blocks^2.
  return {
    ref,
    inc,
    face: satAxis % 3,
    dot: state.scalar(`sat_d${satAxis}`, 1e6),
    overlap: state.scalar(`sat_o${satAxis}`),
  };
};

/**
 * Finds contacts between the two boxes, when they overlap on all 6 face axes. Run in the pair
 * check, with both boxes and their vertices in scratch.
 *
 * ponytail: face axes only, no edge-edge axes; two cubes crossing edge to edge are pushed apart
 * along a face instead of the true edge normal.
 */
export function findContacts(state: RigidState, asBody: FunctionContext): void {
  const offset = math`${ownBox(state).centre} - ${otherBox(state).centre}`;
  const best = state.scalar("sat_best");
  const chosen = state.count("sat_axis");
  for (let satAxis = 0; satAxis < 6; satAxis++) {
    const { ref, inc, face, dot, overlap } = axisOf(state, satAxis);
    const faceAxis = ref.axes[face];
    math`${offset} · ${faceAxis}`.into(dot);
    math`${ref.half} + (abs(${inc.axes[0]} · ${faceAxis}) + abs(${inc.axes[1]} · ${faceAxis}) + abs(${inc.axes[2]} · ${faceAxis}) - abs(${dot})) / ${ref.half}`.into(
      overlap,
    );
  }
  const overlaps = Array.from({ length: 6 }, (_, satAxis) => axisOf(state, satAxis).overlap);
  asBody.if(and(...overlaps.map((candidate) => candidate.greaterThan(0))), (asBodyOverlapping) => {
    best.assign(overlaps[0], asBodyOverlapping);
    chosen.set(0, asBodyOverlapping);
    overlaps.slice(1).forEach((candidate, index) =>
      asBodyOverlapping.if(candidate.lessThan(best), () => {
        best.assign(candidate);
        chosen.set(index + 1);
      }),
    );
    state.fn.pairAxes.forEach((fn, satAxis) => asBodyOverlapping.if(chosen.equal(satAxis), () => fn.run()));
  });
}

/**
 * Builds `pair/axis_<satAxis>`: contacts along axis `satAxis`. Vertices of the other box that crossed the
 * reference face, and vertices of the reference box inside the other box, both within `slop` of
 * the edges, so boxes stacked edge to edge still touch.
 */
export function defineAxes(state: RigidState, tuning: RigidTuning): void {
  const hits = state.count("pair_hits");
  const normal = state.vector("sat_n");
  // Records `slot` at depth `deep`, built once since every axis records the same slots.
  const recorders = new Map<string, FunctionRef>();
  const record = (slot: number, deep: Score, label: string) => {
    const key = `pair/hit_${slot}_${label}`;
    let ref = recorders.get(key);
    if (!ref) {
      ref = state.dp.createFunction(key);
      ref.build(() => {
        const contact = state.contact(slot);
        contact.hit.set(1);
        contact.normal.assign(normal);
        contact.depth.assign(deep);
        hits.add(1);
      });
      recorders.set(key, ref);
    }
    return ref;
  };
  state.fn.pairAxes.forEach((fn, satAxis) =>
    fn.build((asBody) => {
      const { ref, inc, face, dot } = axisOf(state, satAxis);
      const sign = state.count("sat_sign");
      const local = state.vector("sat_l");
      const depth = state.scalar("sat_depth");
      // The normal points from the other body toward this one, whichever box is the reference.
      sign.set(1);
      asBody.if(dot.lessThan(0), () => sign.set(-1));
      math`${ref.axes[face]} * ${sign} / ${ref.half}`.into(normal);

      const hit = (slot: number, deep: Score, label: string, extra: Condition[]) =>
        asBody.if(and(deep.greaterThan(0), ...extra), () =>
          record(slot, deep, label).run(),
        );
      // How far inside each face of `box` the local point is, counting `slop` past the edge.
      const room = state.vector("sat_room");
      const within = (box: Box) => {
        const lim = math`${box.half} + ${tuning.slop}`;
        return math`vec(${lim} - abs(${local.x}), ${lim} - abs(${local.y}), ${lim} - abs(${local.z}))`;
      };

      for (let j = 0; j < VERTICES; j++) {
        // A vertex of the incident box: how far past the reference face, and inside its rim.
        const slot = inc.slots + j;
        const vertex = state.contact(slot).point;
        math`vec((${vertex} - ${ref.centre}) · ${ref.axes[0]}, (${vertex} - ${ref.centre}) · ${ref.axes[1]}, (${vertex} - ${ref.centre}) · ${ref.axes[2]}) / ${ref.half}`.into(
          local,
        );
        // This body lies along +n from the other, so its vertices cross the other's face going -n.
        const facing =
          satAxis < 3
            ? math`${ref.half} - ${local.components[face]} * ${sign}`
            : math`${ref.half} + ${local.components[face]} * ${sign}`;
        facing.into(depth);
        within(ref).into(room);
        hit(
          slot,
          depth,
          "crossed",
          [0, 1, 2]
            .filter((side) => side !== face)
            .map((side) => room.components[side].atLeast(0)),
        );
      }
      for (let j = 0; j < VERTICES; j++) {
        // A vertex of the reference box inside the incident box sinks by the full overlap.
        const slot = ref.slots + j;
        const vertex = state.contact(slot).point;
        math`vec((${vertex} - ${inc.centre}) · ${inc.axes[0]}, (${vertex} - ${inc.centre}) · ${inc.axes[1]}, (${vertex} - ${inc.centre}) · ${inc.axes[2]}) / ${inc.half}`.into(
          local,
        );
        within(inc).into(room);
        hit(
          slot,
          state.scalar("sat_best"),
          "inside",
          room.components.map((slack) => slack.atLeast(0)),
        );
      }
    }),
  );
}
