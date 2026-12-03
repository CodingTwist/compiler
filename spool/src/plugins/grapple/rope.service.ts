import { Pos, Particle, EntityAnchor, Detect, not } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type {
  GrappleConfig,
  GrappleFunctions,
  GrappleSelectors,
  Scratch,
  StateRepository,
} from "./state";

/**
 * Rope particle. Redrawn every tick, so it must be short-lived and still, or old frames
 * smear.
 */
const ROPE_PARTICLE = Particle("electric_spark");

interface RopeDeps {
  scratch: Scratch;
  selectors: GrappleSelectors;
  repo: StateRepository;
  config: GrappleConfig;
  fn: GrappleFunctions;
}

/** Draws the visible rope as a line of particles from the hand to the anchor. */
export function createRopeService(deps: RopeDeps) {
  // A particle a block toward the anchor until the aim is reached; the cap stops it if the aim is slightly off.
  deps.fn.rope.build(
    (asPlayer) =>
      void asPlayer.while(
        not(Detect.entity(deps.selectors.aimReached())),
        (asPlayerStepping) =>
          asPlayerStepping.particle(
            ROPE_PARTICLE,
            Pos.here(),
            Pos(0, 0, 0),
            0,
            1,
          ),
        {
          max: deps.config.maxSteps,
          advance: (chain) => chain.ahead(1),
        },
      ),
  );

  return {
    /**
     * Draws this player's rope for one tick. Run as and at the player.
     * Temporarily tags their anchor `grapple._aim` so `facing entity` can target it.
     */
    draw(asPlayer: FunctionContext): void {
      const ropeId = deps.scratch.scalar("rope_id");

      ropeId.assign(deps.repo.id.score(deps.selectors.self()));
      deps.selectors
        .anchors()
        .forEach(
          (asAnchor) =>
            asAnchor.if(
              deps.repo.id.score(asAnchor.self).equal(ropeId),
              (asOurs) => asOurs.self.tags.add("grapple._aim"),
            ),
          { at: false },
        );

      // Start at the hand (`^-0.4 ^-0.4 ^1`) so particles don't cover the first-person
      // view.
      asPlayer
        .execute()
        .anchored(EntityAnchor.EYES)
        .positioned(Pos.local(-0.4, -0.4, 1))
        .facingEntity(deps.selectors.aimTarget(), EntityAnchor.FEET)
        .run(() => deps.fn.rope.run());
      deps.selectors.aimTarget().tags.remove("grapple._aim");
    },
  };
}

/** The visible-rope service - whatever {@link createRopeService} returns. */
export type RopeService = ReturnType<typeof createRopeService>;
