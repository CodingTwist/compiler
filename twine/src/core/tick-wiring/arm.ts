// An area's activation check: score/players polls, or location advancements.
import { Pos, Range, Trigger } from "@helix-mc/helix";
import type { FunctionContext, Dimension, Score } from "@helix-mc/helix";
import type { ModuleRef } from "../module.interface";
import type { Zone } from "../area";
import { triggerZones } from "../regions";
import type { Wiring } from "./types";
import { emitPresence } from "./presence";
import { scoreOf, scoreRange } from "./score";
import { membersOf } from "../rooms";

/**
 * The area's activation check, only while `active == 0`.
 *
 * - Geometric triggers activate when a player enters any zone; see {@link emitPresence} for
 * leaving.
 * - `score` triggers activate when the score matches, and latch unless `latch: false`.
 * - `entrances` triggers move players in through location advancements, and activate when
 * anyone is in.
 */
export function emitArm(
  w: Wiring,
  ref: ModuleRef,
  ctx: FunctionContext,
  dim: Dimension | undefined,
  gates: Score[],
): void {
  const { meta } = w.graph.nodes.get(ref)!;
  const trigger = meta.trigger!;
  const activate = w.activateOf.get(ref)!;
  if (trigger.kind === "entrances") {
    armEntrances(w, ref, dim, gates);
    // Membership also changes without an entrance (`place`, a copied score, a reload).
    ctx.if(w.flags.score(meta.name).equal(0), (off) =>
      off.whenEntity(membersOf(w.rooms.get(ref)!), (any) => any.call(activate)),
    );
    return;
  }
  if (trigger.kind !== "score" && trigger.kind !== "players") {
    armByAdvancement(w, ref, triggerZones(trigger), dim, gates);
    return;
  }
  ctx.if(w.flags.score(meta.name).equal(0), (off) => {
    if (trigger.kind === "score") {
      off.if(scoreOf(w, trigger).matches(scoreRange(trigger)), (hit) =>
        hit.call(activate),
      );
    } else if (trigger.kind === "players") {
      off.whenEntity(trigger.selector, (any) => any.call(activate));
    }
  });
}

/**
 * Arms a geometric area with `minecraft:location` advancements, so a dormant area costs nothing per
 * tick.
 *
 * Vanilla checks `location` about once a second, so entry can lag up to 1s, and it tests the
 * player's feet. Leaving can't be a trigger, so {@link emitPresence} still polls.
 */
function armByAdvancement(
  w: Wiring,
  ref: ModuleRef,
  zones: Zone[],
  dim: Dimension | undefined,
  gates: Score[],
): void {
  const { meta } = w.graph.nodes.get(ref)!;
  const activate = w.activateOf.get(ref)!;
  const self = w.flags.score(meta.name);
  zones.forEach((zone, i) => {
    const name = `${w.graph.paths.get(ref)!}/enter_${i}`;
    if (w.dp.functionRef(w.dp.functionName(name))) return; // area reached from a second parent: already armed
    const trigger = locationOf(zone, dim);
    w.dp.event(name, trigger, (ctx) => {
      const chain = ctx.execute();
      for (const gate of gates) chain.ifScoreMatches(gate, Range.exactly(1));
      chain.ifScoreMatches(self, Range.exactly(0));
      if (zone.shape === "sphere") {
        chain
          .positioned(Pos(...zone.center))
          .ifEntity(ctx.self.distance(Range.atMost(zone.radius)));
      }
      chain.run((hit) => hit.call(activate));
    });
  });
}

/**
 * One `location` advancement per entrance: walking in as someone not already in the room runs
 * `<path>/enter` as them.
 */
function armEntrances(
  w: Wiring,
  ref: ModuleRef,
  dim: Dimension | undefined,
  gates: Score[],
): void {
  const { meta } = w.graph.nodes.get(ref)!;
  const room = w.rooms.get(ref)!;
  const enter = w.enterOf.get(ref)!;
  triggerZones(meta.trigger!).forEach((zone, i) => {
    const name = `${w.graph.paths.get(ref)!}/enter_${i}`;
    if (w.dp.functionRef(w.dp.functionName(name))) return; // reached from a second parent
    const trigger = locationOf(zone, dim);
    w.dp.event(name, trigger, (ctx) => {
      const chain = ctx.execute();
      for (const gate of gates) chain.ifScoreMatches(gate, Range.exactly(1));
      chain.unlessScoreMatches(
        room.objective.score(ctx.self),
        Range.exactly(room.id),
      );
      if (zone.shape === "sphere") {
        chain
          .positioned(Pos(...zone.center))
          .ifEntity(ctx.self.distance(Range.atMost(zone.radius)));
      }
      chain.run((hit) => hit.call(enter));
    });
  });
}

/** A `location` trigger for standing in `zone` (a sphere is tested as its bounding box). */
function locationOf(zone: Zone, dim: Dimension | undefined) {
  const [from, to] =
    zone.shape === "sphere"
      ? [
          zone.center.map((c) => c - zone.radius),
          zone.center.map((c) => c + zone.radius),
        ]
      : [zone.from, zone.to];
  // Cuboid corners are inclusive blocks, so the box runs to the far block's far face.
  const far = zone.shape === "sphere" ? 0 : 1;
  const axis = (k: number) => ({
    min: Math.min(from[k], to[k]),
    max: Math.max(from[k], to[k]) + far,
  });
  return Trigger.location({
    ...(dim ? { dimension: dim } : {}),
    position: { x: axis(0), y: axis(1), z: axis(2) },
  });
}
