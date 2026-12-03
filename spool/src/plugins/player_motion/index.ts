import { Datapack, ScoreVec3, Unit, math } from "@helix-mc/helix";
import type { FunctionRef, Score, Selector } from "@helix-mc/helix";
import type { KitPlugin } from "../../plugin";
import { createInternals } from "./context";
import { defineInit } from "./init";
import { defineStore } from "./store";
import { defineLaunch } from "./launch";
import { defineMath } from "./math";
import { defineApi } from "./api";

// A typed port of the `player_motion` datapack (https://github.com/MulverineX/player_motion).
//
// Launches a player by applying an `apply_impulse` enchantment on a dummy saddle, with the
// velocity split into per-bit scores. Only the modern API, without macros: the macro-based
// upstream paths (large vectors, mismatched context, polar rotation, deprecated functions)
// aren't ported and `return fail`. Everything is inlined into the consuming pack's namespace.
//
//   installKit([playerMotion]);
//   const motion = dp.playerMotion();
//   motion.launchLocal(asPlayer.self, { up: 0.8, forward: 1.2 });

/** One axis of a velocity in blocks/tick: a number, or a score read at its own scale. */
export type Speed = number | Score;

/**
 * A velocity relative to the player's facing. Missing axes are 0. A `ScoreVec3` reads as
 * sideways/up/forward.
 */
export type LocalVelocity =
  | ScoreVec3
  | {
      /** Strafe: right (+) / left (-). */
      readonly sideways?: Speed;
      /** Vertical: up (+) / down (-). */
      readonly up?: Speed;
      /** Along the line of sight: forward (+) / backward (-). */
      readonly forward?: Speed;
    };

/** A velocity along world axes. Missing axes are 0. */
export type GlobalVelocity =
  | ScoreVec3
  | { readonly x?: Speed; readonly y?: Speed; readonly z?: Speed };

/** The plugin's functions and input, built once per pack. */
interface Internals {
  readonly launchLocal: FunctionRef;
  readonly launchGlobal: FunctionRef;
  /** The `$x/$y/$z player_motion.api.launch` inputs, in blocks/tick. */
  readonly velocity: ScoreVec3;
  /** 1 makes the next launch skip the gamemode swap. */
  readonly sustain: Score;
}

const installed = new WeakMap<Datapack, Internals>();

function defineInternals(dp: Datapack): Internals {
  const internals = createInternals(dp);
  defineInit(internals);
  defineStore(internals);
  defineLaunch(internals);
  defineMath(internals);
  defineApi(internals);
  return {
    launchLocal: internals.fLaunchLocal,
    launchGlobal: internals.fLaunchGlobal,
    velocity: internals.input.scaled(Unit.TEN_THOUSANDTHS),
    sustain: internals.sustain,
  };
}

/** Launches players, as and at each of them. Get it from `dp.playerMotion()`. */
export interface PlayerMotion {
  /** Launches `players` relative to their facing. */
  launchLocal(players: Selector, velocity: LocalVelocity): void;
  /**
   * Launches `players` along world axes.
   * Values beyond +/-12398 per axis aren't supported and `return fail`.
   */
  launchGlobal(players: Selector, velocity: GlobalVelocity): void;
  /**
   * Like {@link launchLocal}, but for a per-tick sustained push (thrust, grapple, swing).
   *
   * Skips the gamemode swap, so the player must already be moving; start from standstill
   * with {@link launchLocal}.
   */
  applyLocal(players: Selector, velocity: LocalVelocity): void;
  /**
   * Like {@link launchGlobal}, but sustained per tick. See {@link applyLocal}.
   *
   * Past +/-12398 it fails before clearing the sustain flag, which can leak into the next
   * launch. Not an issue at per-tick speeds.
   */
  applyGlobal(players: Selector, velocity: GlobalVelocity): void;
}

declare module "@helix-mc/helix" {
  interface Datapack {
    /** Installs the {@link PlayerMotion} library (idempotent) and returns its handle. */
    playerMotion(): PlayerMotion;
  }
}

type Axes = readonly [Speed?, Speed?, Speed?];

/** Sets the inputs and runs the launch function as and at each player. */
function launch(
  motion: Internals,
  players: Selector,
  local: boolean,
  sustain: boolean,
  axes: Axes,
): void {
  const setInputs = (): void => {
    if (sustain) motion.sustain.set(1);
    motion.velocity.components.forEach((input, i) => {
      const speed = axes[i] ?? 0;
      if (typeof speed === "number") input.set(speed);
      else math`${speed}`.into(input);
    });
  };
  const fire = (): void =>
    (local ? motion.launchLocal : motion.launchGlobal).run();
  // Only the launch reads the position, so for @s just it moves: one `execute at @s` line.
  if (players.reach() === "self") {
    setInputs();
    players.forEach(fire, { at: true });
  } else
    players.forEach(() => {
      setInputs();
      fire();
    });
}

const localAxes = (velocity: LocalVelocity): Axes =>
  velocity instanceof ScoreVec3
    ? velocity.components
    : [velocity.sideways, velocity.up, velocity.forward];
const globalAxes = (velocity: GlobalVelocity): Axes =>
  velocity instanceof ScoreVec3
    ? velocity.components
    : [velocity.x, velocity.y, velocity.z];

/** Installs `dp.playerMotion()`: launch players. */
export const playerMotion: KitPlugin = {
  name: "player_motion",
  install() {
    Datapack.prototype.playerMotion = function (this: Datapack): PlayerMotion {
      // plugin() on every call, so twine counts each module that uses it.
      const home = this.root.plugin("player_motion");
      let motion = installed.get(this.root);
      if (!motion) installed.set(this.root, (motion = defineInternals(home)));
      const internals = motion;
      return {
        launchLocal: (players, velocity) =>
          launch(internals, players, true, false, localAxes(velocity)),
        launchGlobal: (players, velocity) =>
          launch(internals, players, false, false, globalAxes(velocity)),
        applyLocal: (players, velocity) =>
          launch(internals, players, true, true, localAxes(velocity)),
        applyGlobal: (players, velocity) =>
          launch(internals, players, false, true, globalAxes(velocity)),
      };
    };
  },
};
