// Lowers the `consumable` component for a version, as SNBT values (`num` wraps floats) or JSON.
import { unsupported } from "../../../../versions/registry";
import type { VersionProfile } from "../../../../versions/profile";
import type { NbtInput } from "../../../values/nbt";
import type {
  Consumable,
  ConsumeEffect,
  EffectInstance,
  ConsumeSound,
} from "../../../values/item/consumable";
import { atLeast } from "../since";
import { dropsSound } from "../sound";

const sound = (s: ConsumeSound, num: (n: number) => NbtInput): NbtInput =>
  "render" in s
    ? s.render()
    : ({
        sound_id: s.id.render(),
        range: s.range === undefined ? undefined : num(s.range),
      } as NbtInput);

function effect(e: EffectInstance): Record<string, NbtInput | undefined> {
  return {
    id: e.id.render(),
    amplifier: e.amplifier,
    duration: e.duration,
    ambient: e.ambient,
    show_particles: e.showParticles,
    show_icon: e.showIcon,
  };
}

function consumeEffect(
  e: ConsumeEffect,
  version: VersionProfile,
  num: (n: number) => NbtInput,
): NbtInput {
  const type = `minecraft:${e.type}`;
  switch (e.type) {
    case "apply_effects":
      return {
        type,
        effects: e.effects.map(effect) as NbtInput[],
        probability:
          e.probability === undefined ? undefined : num(e.probability),
      } as NbtInput;
    case "remove_effects":
      return { type, effects: e.effects.map((x) => x.render()) };
    case "teleport_randomly":
      return {
        type,
        diameter: e.diameter === undefined ? undefined : num(e.diameter),
      } as NbtInput;
    case "play_sound":
      if (dropsSound(e.sound, version))
        throw new Error(`play_sound needs a sound on ${version.id}`);
      return { type, sound: sound(e.sound, num) };
    default:
      return { type };
  }
}

/** The component's value. Throws before 1.21.2, and for an animation the version lacks. */
export function consumableValue(
  c: Consumable,
  version: VersionProfile,
  num: (n: number) => NbtInput,
): NbtInput {
  if (!atLeast(version, "1.21.2"))
    unsupported("Item.consumable()", "1.21.2", version);
  const newSpear = atLeast(version, "1.21.11");
  let animation: string | undefined = c.animation;
  if (animation === "trident" && !newSpear) animation = "spear";
  else if (animation === "spear" && !newSpear)
    unsupported("ItemUseAnimation.SPEAR", "1.21.11", version);
  if (animation === "bundle" && !atLeast(version, "1.21.4"))
    unsupported("ItemUseAnimation.BUNDLE", "1.21.4", version);
  const out: Record<string, NbtInput | undefined> = {
    consume_seconds:
      c.consumeSeconds === undefined ? undefined : num(c.consumeSeconds),
    animation,
    sound:
      c.sound && !dropsSound(c.sound, version)
        ? sound(c.sound, num)
        : undefined,
    has_consume_particles: c.hasConsumeParticles,
    on_consume_effects: c.onConsumeEffects?.map((e) =>
      consumeEffect(e, version, num),
    ),
  };
  return Object.fromEntries(
    Object.entries(out).filter(([, v]) => v !== undefined),
  ) as NbtInput;
}
