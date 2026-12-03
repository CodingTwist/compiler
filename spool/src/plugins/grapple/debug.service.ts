import { Component, TellrawText, text } from "@helix-mc/helix";
import type { FunctionContext, TellrawPart } from "@helix-mc/helix";
import type {
  GrappleSelectors,
  Scratch,
  StateRepository,
  SwingScratch,
} from "./state";

interface DebugDeps {
  scratch: Scratch;
  selectors: GrappleSelectors;
  repo: StateRepository;
}

/** Optional swing readouts, gated by the `DEBUG`/`LOG` flags. Read-only. */
export function createDebugService(deps: DebugDeps) {
  /** Reads the player's yaw and pitch (x100) into work scores. Run as the player. */
  function readFacing(asPlayer: FunctionContext) {
    const yaw = deps.scratch.scalar("face_yaw");
    const pitch = deps.scratch.scalar("face_pitch");
    const me = deps.selectors.self();
    yaw.scaled(100).set(me.rotation.yaw, asPlayer);
    pitch.scaled(100).set(me.rotation.pitch, asPlayer);
    return { yaw, pitch };
  }

  return {
    /**
     * Action-bar readout of dist^2, rope^2 and dot.
     * The rope is taut when dist^2 >= rope^2; if dist^2 never gets there, you're free-falling.
     */
    readout(scratch: SwingScratch, asPlayer: FunctionContext): void {
      const { yaw, pitch } = readFacing(asPlayer);
      const toPart = (part: string | TellrawPart): TellrawPart =>
        typeof part === "string" ? text(part) : part;
      deps.selectors
        .self()
        .sendActionbar(
          Component(
            new TellrawText(
              [
                "grapple  dist²=",
                scratch.distSq,
                "  rope²=",
                deps.repo.ropeLenSqOf(),
                "  dot=",
                scratch.dot,
                "  facing=",
                yaw,
                "/",
                pitch,
              ].map(toPart),
            ),
          ),
        );
    },

    /**
     * Logs the full swing state to chat each tick, so it lands in `logs/latest.log` for
     * analysis.
     *
     * Positions and velocity are in decimetres; dist^2, rope^2 and dot in scale^2.
     * `#log_frame` orders
     * lines within a second, since log timestamps are per second.
     */
    log(scratch: SwingScratch, asPlayer: FunctionContext): void {
      const frame = deps.scratch.scalar("log_frame");
      frame.add(1);
      const { yaw, pitch } = readFacing(asPlayer);
      deps.selectors
        .self()
        .sendMessage([
          "[g] f=",
          frame,
          " pos=",
          scratch.pos.x,
          " ",
          scratch.pos.y,
          " ",
          scratch.pos.z,
          " vel=",
          scratch.velocity.x,
          " ",
          scratch.velocity.y,
          " ",
          scratch.velocity.z,
          " facing=",
          yaw,
          " ",
          pitch,
          " d2=",
          scratch.distSq,
          " r2=",
          deps.repo.ropeLenSq.score(deps.selectors.self()),
          " dot=",
          scratch.dot,
        ]);
    },
  };
}

/** The debug readout service - whatever {@link createDebugService} returns. */
export type DebugService = ReturnType<typeof createDebugService>;
