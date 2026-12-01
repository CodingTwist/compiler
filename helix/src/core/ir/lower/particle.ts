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
    (c) => Math.round((c / 255) * 1e4) / 1e4,
  );

/** `1.0f` in SNBT, `1.0` as a bare 1.20.4-era command argument. */
const plain = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));

/**
 * The particle id plus options: SNBT on 1.20.5+, space-separated arguments before.
 *
 * ponytail: pre-1.20.5 dust_color_transition order is `from scale to`.
 */
export function particleString(
  p: ParticleOptionsValue,
  v: VersionProfile,
): string {
  const o = p.options;
  const modern = atLeast(v, "1.20.5");
  if (o.kind === "dust") {
    return (
      p.baseId() +
      (modern
        ? toSnbt({ color: rgb(o.color).map(Float), scale: Float(o.scale) }, v)
        : ` ${rgb(o.color).map(plain).join(" ")} ${plain(o.scale)}`)
    );
  }
  if (o.kind === "trail") {
    if (!atLeast(v, "1.21.4")) unsupported("The trail particle", "1.21.4", v);
    // A macro arg goes in raw: it is substituted as the entity's own `[x,y,z]` list.
    const target =
      "render" in o.target
        ? o.target.render()
        : toSnbt(o.target.map(Double), v);
    const color = toSnbt(rgb(o.color).map(Float), v);
    return `${p.baseId()}{color:${color},target:${target},duration:${o.duration}}`;
  }
  return (
    p.baseId() +
    (modern
      ? toSnbt(
          {
            from_color: rgb(o.from).map(Float),
            to_color: rgb(o.to).map(Float),
            scale: Float(o.scale),
          },
          v,
        )
      : ` ${rgb(o.from).map(plain).join(" ")} ${plain(o.scale)} ${rgb(o.to).map(plain).join(" ")}`)
  );
}

/** A particle as JSON, `{type, ...options}`, as enchantment effects take it. */
export function particleJson(
  p: Particle,
  v: VersionProfile,
): Record<string, unknown> {
  if (!(p instanceof ParticleOptionsValue)) return { type: p.render() };
  const o = p.options;
  const type = p.baseId();
  if (o.kind === "dust") return { type, color: rgb(o.color), scale: o.scale };
  if (o.kind === "dust_color_transition")
    return {
      type,
      from_color: rgb(o.from),
      to_color: rgb(o.to),
      scale: o.scale,
    };
  if (!atLeast(v, "1.21.4")) unsupported("The trail particle", "1.21.4", v);
  if (!Array.isArray(o.target))
    throw new Error(
      "a trail particle in JSON needs a fixed target, not a macro value",
    );
  return { type, color: rgb(o.color), target: o.target, duration: o.duration };
}
