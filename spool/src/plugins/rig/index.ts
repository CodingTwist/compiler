/**
 * The `rig` plugin: a `Display` model riding an entity, kept facing its way and cleaned up when it dies.
 *
 *   const sentinel = rig(dp.group("sentinel"), { name: "sentinel", model });
 *   sentinel.summonOn(asVehicle, () => Selector.allEntities().tag("fresh").limit(1));  // at the vehicle
 *   // each poll, as the vehicle:
 *   sentinel.face(asVehicle);
 *   sentinel.relayHits(asVehicle, { damage: 4 });
 *   // once a second: markOrphans, then claim as each live vehicle, then sweep
 *
 * Every member keeps its own rotation and a killed vehicle only dismounts its riders, which is
 * why facing and cleanup need commands at all.
 */
import {
  Interaction,
  Pos,
  Range,
  Relation,
  Selector,
  displayPose,
} from "@helix-mc/helix";
import { atLeast } from "@helix-mc/helix/internal";
import type { Datapack, FunctionContext, FunctionRef } from "@helix-mc/helix";
import type { Rig, RigFn, RigOptions } from "./types";

export type { Relay, Rig, RigFn, RigOptions } from "./types";

/** Functions every rig in a pack shares, by key; their bodies don't depend on the rig. */
const shared = new WeakMap<Datapack, Map<string, FunctionRef>>();

/** The pack-wide `rig/<key>` function, built by `body` on first use. */
function sharedFn(
  dp: Datapack,
  key: string,
  body: (asCaller: FunctionContext) => void,
): FunctionRef {
  let fns = shared.get(dp.root);
  if (!fns) shared.set(dp.root, (fns = new Map()));
  let ref = fns.get(key);
  if (!ref) {
    ref = dp.root.plugin("rig").createFunction(key);
    ref.build(body);
    fns.set(key, ref);
  }
  return ref;
}

/** A rig for `model`; its functions are created on first use. */
export function rig(dp: Datapack, opts: RigOptions): Rig {
  const { name, model } = opts;
  const group = `${name}_rig`;
  model.named(group);
  const fn: RigFn =
    opts.fn ??
    ((name, body, options) => {
      const ref = options?.public ? dp.public(name) : dp.createFunction(name);
      ref.build(body);
      return ref;
    });
  const created = new Map<string, FunctionRef>();
  // Each function once, however often a method is emitted.
  const once = (key: string, make: () => FunctionRef) => {
    if (!created.has(key)) created.set(key, make());
    return created.get(key)!;
  };
  // A fresh selector each use, since Selector builders mutate in place.
  const roots = () => model.rootSelector();
  const orphan = `${name}.orphan`;
  const byRotate = atLeast(dp.version, "1.21.2");

  const faceOne = () =>
    once("face_one", () => {
      const ref = fn("face_one", (asRoot) => {
        if (byRotate) {
          // Facing a point straight ahead copies the yaw without reading NBT.
          const turn = (asMember: FunctionContext) =>
            asMember.self.rotation.face(Pos.local(0, 0, 1));
          turn(asRoot);
          // Only its own members: other riders, like limb bones, keep their rotation.
          asRoot.self.on(Relation.PASSENGERS, turn, asRoot.self.tag(group));
          return;
        }
        // The rig tags itself so it's still findable after `on vehicle` switches `@s`.
        const cur = `${name}.cur`;
        const me = roots().tag(cur).limit(1);
        asRoot.self.tags.add(cur);
        asRoot.self.on(Relation.VEHICLE, (asVehicle) =>
          me.rotation.yaw.set(asVehicle.self.rotation.yaw),
        );
        asRoot.self.on(
          Relation.PASSENGERS,
          (asMember) => asMember.self.rotation.yaw.set(me.rotation.yaw),
          asRoot.self.tag(group),
        );
        asRoot.self.tags.remove(cur);
      });
      if (!byRotate) dp.allowNbtRead(ref, "rig yaw copy");
      return ref;
    });

  return {
    get roots() {
      return roots();
    },
    summonOn(asCaller, vehicle, mounted) {
      const fresh = `${name}.new`;
      asCaller.summon(model.toNbt().tagged(fresh), Pos.rel(0, 0, 0));
      roots()
        .tag(fresh)
        .distance(Range.atMost(1))
        .forEach((asRoot) => asRoot.self.vehicle.set(vehicle()), { at: false });
      if (mounted) vehicle().forEach(() => mounted.run(), { at: false });
      // Reached through the vehicle, since mounting may have moved it.
      asCaller
        .execute()
        .as(vehicle())
        .on(Relation.PASSENGERS)
        .run((asRoot) => asRoot.self.tags.remove(fresh));
    },
    replace(asVehicle, vehicles, mounted) {
      const [host, old, cur] = [`${name}.host`, `${name}.old`, `${name}.cur`];
      const fresh = `${name}.new`;
      const rootOf = (asVehicle: FunctionContext) =>
        asVehicle
          .execute()
          .on(Relation.PASSENGERS, asVehicle.self.tag(`${group}_0`));
      asVehicle.self.tags.add(host);
      // Off first, since a mob seats one passenger.
      rootOf(asVehicle).run((asRoot) => {
        asRoot.self.tags.add(old);
        asRoot.self.vehicle.clear();
      });
      asVehicle.summon(model.toNbt().tagged(fresh), Pos.rel(0, 0, 0));
      roots()
        .tag(fresh)
        .distance(Range.atMost(1))
        .forEach(
          (asRoot) =>
            asRoot.self.vehicle.set(
              vehicles().tag(host).distance(Range.atMost(1)).limit(1),
            ),
          { at: false },
        );
      // The caller is the vehicle, so no scan is needed to run as it.
      mounted?.run();
      // Reached through the vehicle, since mounting may have moved it.
      rootOf(asVehicle).run((asRoot) => {
        asRoot.self.tags.remove(fresh);
        asRoot.self.tags.add(cur);
      });
      asVehicle
        .execute()
        .as(roots().tag(old).distance(Range.atMost(4)).limit(1))
        .run((asOldRoot) => {
          asOldRoot
            .execute()
            .on(Relation.PASSENGERS)
            .unlessEntity(asOldRoot.self.tag(group))
            .run((asRider) => {
              asRider.self.vehicle.clear();
              asRider.self.vehicle.set(roots().tag(cur).limit(1));
            });
          // Recursive, since hitboxes ride members that ride the root.
          asOldRoot.self.killWithPassengers();
        });
      rootOf(asVehicle).run((asRoot) => asRoot.self.tags.remove(cur));
      asVehicle.self.tags.remove(host);
    },
    face(asVehicle) {
      const one = faceOne();
      const chain = asVehicle.execute();
      // `rotated as @s` rereads the yaw: the `at @s` one is from before this tick's hooks turned it.
      if (byRotate) chain.rotatedAs(asVehicle.self).level();
      chain.on(Relation.PASSENGERS, asVehicle.self.tag(`${group}_0`));
      if (byRotate) chain.positionedAs(asVehicle.self);
      chain.run(() => one.run());
    },
    relayHits(asVehicle, relay) {
      // `on attacker` finds the hitter without reading NBT.
      const attacked = sharedFn(dp, "attacked", (asHitbox) =>
        asHitbox.self.on(Relation.ATTACKER, (asAttacker) =>
          asAttacker.return_(1),
        ),
      );
      const key =
        `relay_hit/${relay.damage}_${relay.type?.render() ?? "generic"}`.replace(
          /\W/g,
          (char) => (char === "/" ? char : "_"),
        );
      const hit = sharedFn(dp, key, (asHitbox) => {
        asHitbox
          .execute()
          .on(Relation.VEHICLE)
          .on(Relation.VEHICLE)
          .run((asVehicle) =>
            asVehicle.self.health.damage(relay.damage, relay.type),
          );
        // ponytail: one relayed hit per poll - the record only keeps the last one.
        asHitbox.self.data.as(Interaction).attack.remove();
      });
      asVehicle
        .execute()
        .on(Relation.PASSENGERS)
        .on(Relation.PASSENGERS, asVehicle.self.tag(`${group}_hitbox`))
        .ifFunction(attacked)
        .run(() => hit.run());
    },
    markOrphans: () => roots().tags.add(orphan),
    claim: (asVehicle) =>
      asVehicle.self.on(Relation.PASSENGERS, (asRoot) =>
        asRoot.self.tags.remove(orphan),
      ),
    sweep() {
      roots().tag(orphan).killWithPassengers();
    },
    pose(asVehicle, self, members, pose, duration) {
      for (const member of members) {
        const chain = asVehicle.execute();
        if (self) chain.as(self);
        // Member 0 is the root (one hop); the others ride the root (two hops).
        chain.on(Relation.PASSENGERS);
        if (member !== 0) chain.on(Relation.PASSENGERS);
        chain.run((asMember) =>
          asMember.self
            .tag(`${group}_${member}`)
            .data.mergeAll(displayPose(pose(member), duration)),
        );
      }
    },
  };
}
