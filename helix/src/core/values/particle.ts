import { ResourceId } from "./resource";
import type { CommandValue } from "./value";

/** A particle's options; the IR renders them per version. */
export type ParticleOptions =
  | { kind: "dust"; color: number; scale: number }
  | { kind: "dust_color_transition"; from: number; to: number; scale: number }
  | {
      kind: "trail";
      color: number;
      target: readonly [number, number, number] | CommandValue;
      duration: number;
    };

/**
 * A particle id plus options, e.g. `dust` with a colour and size. Works anywhere a
 * `Particle` does; the IR renders the options for each version.
 */
export class ParticleOptionsValue extends ResourceId<"minecraft:particle_type"> {
  /** Marks it as rendered by the IR (see `isLowered`). */
  protected readonly lowered = true;

  constructor(
    id: string,
    readonly options: ParticleOptions,
  ) {
    super(id, "minecraft:particle_type");
  }

  render(): string {
    // Throw instead of dropping options: a bare id wouldn't parse.
    throw new Error(
      `${super.render()} carries particle options, which render differently per ` +
        `version - pass it to a command (a biome's ambient particle wants ` +
        `\`particleRaw\` instead).`,
    );
  }

  /** The bare particle id, without options. */
  baseId(): string {
    return super.render();
  }
}

/**
 * Coloured dust particle, any colour and size.
 *
 *   asCaller.particle(Dust(0xff3b00, 1.5), Pos.here(), Pos(0, 0, 0), 0, 1);
 *   // 1.21.4:  particle minecraft:dust{color:[1.0f,0.23f,0.0f],scale:1.5f} ...
 *   // 1.20.4:  particle minecraft:dust 1.0 0.23 0.0 1.5 ...
 *
 * `scale` is clamped by vanilla to `0.01..4`.
 */
export const Dust = (color: number, scale = 1): ParticleOptionsValue =>
  new ParticleOptionsValue("dust", { kind: "dust", color, scale });

/** Dust that fades from one colour to another. */
export const DustTransition = (
  from: number,
  to: number,
  scale = 1,
): ParticleOptionsValue =>
  new ParticleOptionsValue("dust_color_transition", {
    kind: "dust_color_transition",
    from,
    to,
    scale,
  });

/**
 * A particle that flies from where it spawns to `target` over `duration` ticks (1.21.4+).
 * `target` can be a macro arg such as an entity's `Pos`.
 */
export const Trail = (
  color: number,
  target: readonly [number, number, number] | CommandValue,
  duration: number,
): ParticleOptionsValue =>
  new ParticleOptionsValue("trail", { kind: "trail", color, target, duration });
