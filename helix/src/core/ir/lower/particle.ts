// Lowers a particle with options to its command form for a version.
import { unsupported } from "../../../versions/registry";
import type { VersionProfile } from "../../../versions/profile";
import { Double, Float } from "../../values/nbt";
import { toSnbt } from "./nbt/snbt";
import { atLeast } from "./since";
import { ParticleOptionsValue } from "../../values/particle";
import type { Particle } from "../../values/resource.generated";

/** A packed-RGB int (`0xff0000`) as the `[r,g,b]` float triple every version takes. */
// 4 decimal places; a channel only has 256 steps.
const rgb = (color: number) =>
  [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff].map(
    (channel) => Math.round((channel / 255) * 1e4) / 1e4,
  );

/** `1.0f` in SNBT, `1.0` as a bare 1.20.4-era command argument. */
const plain = (value: number) => (Number.isInteger(value) ? `${value}.0` : String(value));

/**
 * The particle id plus options: SNBT on 1.20.5+, space-separated arguments before.
 *
 * ponytail: pre-1.20.5 dust_color_transition order is `from scale to`.
 */
export function particleString(
  particle: ParticleOptionsValue,
  version: VersionProfile,
): string {
  const options = particle.options;
  const modern = atLeast(version, "1.20.5");
  if (options.kind === "dust") {
    return (
      particle.baseId() +
      (modern
        ? toSnbt({ color: rgb(options.color).map(Float), scale: Float(options.scale) }, version)
        : ` ${rgb(options.color).map(plain).join(" ")} ${plain(options.scale)}`)
    );
  }
  if (options.kind === "trail") {
    if (!atLeast(version, "1.21.4")) unsupported("The trail particle", "1.21.4", version);
    // A macro arg goes in raw: it is substituted as the entity's own `[x,y,z]` list.
    const target =
      "render" in options.target
        ? options.target.render()
        : toSnbt(options.target.map(Double), version);
    const color = toSnbt(rgb(options.color).map(Float), version);
    return `${particle.baseId()}{color:${color},target:${target},duration:${options.duration}}`;
  }
  return (
    particle.baseId() +
    (modern
      ? toSnbt(
          {
            from_color: rgb(options.from).map(Float),
            to_color: rgb(options.to).map(Float),
            scale: Float(options.scale),
          },
          version,
        )
      : ` ${rgb(options.from).map(plain).join(" ")} ${plain(options.scale)} ${rgb(options.to).map(plain).join(" ")}`)
  );
}

/** A particle as JSON, `{type, ...options}`, as enchantment effects take it. */
export function particleJson(
  particle: Particle,
  version: VersionProfile,
): Record<string, unknown> {
  if (!(particle instanceof ParticleOptionsValue)) return { type: particle.render() };
  const options = particle.options;
  const type = particle.baseId();
  if (options.kind === "dust") return { type, color: rgb(options.color), scale: options.scale };
  if (options.kind === "dust_color_transition")
    return {
      type,
      from_color: rgb(options.from),
      to_color: rgb(options.to),
      scale: options.scale,
    };
  if (!atLeast(version, "1.21.4")) unsupported("The trail particle", "1.21.4", version);
  if (!Array.isArray(options.target))
    throw new Error(
      "a trail particle in JSON needs a fixed target, not a macro value",
    );
  return { type, color: rgb(options.color), target: options.target, duration: options.duration };
}
