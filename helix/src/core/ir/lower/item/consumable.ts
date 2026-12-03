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

const sound = (given: ConsumeSound, num: (value: number) => NbtInput): NbtInput =>
  "render" in given
    ? given.render()
    : ({
        sound_id: given.id.render(),
        range: given.range === undefined ? undefined : num(given.range),
      } as NbtInput);

function effect(instance: EffectInstance): Record<string, NbtInput | undefined> {
  return {
    id: instance.id.render(),
    amplifier: instance.amplifier,
    duration: instance.duration,
    ambient: instance.ambient,
    show_particles: instance.showParticles,
    show_icon: instance.showIcon,
  };
}

function consumeEffect(
  onConsume: ConsumeEffect,
  version: VersionProfile,
  num: (value: number) => NbtInput,
): NbtInput {
  const type = `minecraft:${onConsume.type}`;
  switch (onConsume.type) {
    case "apply_effects":
      return {
        type,
        effects: onConsume.effects.map(effect) as NbtInput[],
        probability:
          onConsume.probability === undefined ? undefined : num(onConsume.probability),
      } as NbtInput;
    case "remove_effects":
      return { type, effects: onConsume.effects.map((x) => x.render()) };
    case "teleport_randomly":
      return {
        type,
        diameter: onConsume.diameter === undefined ? undefined : num(onConsume.diameter),
      } as NbtInput;
    case "play_sound":
      if (dropsSound(onConsume.sound, version))
        throw new Error(`play_sound needs a sound on ${version.id}`);
      return { type, sound: sound(onConsume.sound, num) };
    default:
      return { type };
  }
}

/** The component's value. Throws before 1.21.2, and for an animation the version lacks. */
export function consumableValue(
  consumable: Consumable,
  version: VersionProfile,
  num: (value: number) => NbtInput,
): NbtInput {
  if (!atLeast(version, "1.21.2"))
    unsupported("Item.consumable()", "1.21.2", version);
  const newSpear = atLeast(version, "1.21.11");
  let animation: string | undefined = consumable.animation;
  if (animation === "trident" && !newSpear) animation = "spear";
  else if (animation === "spear" && !newSpear)
    unsupported("ItemUseAnimation.SPEAR", "1.21.11", version);
  if (animation === "bundle" && !atLeast(version, "1.21.4"))
    unsupported("ItemUseAnimation.BUNDLE", "1.21.4", version);
  const out: Record<string, NbtInput | undefined> = {
    consume_seconds:
      consumable.consumeSeconds === undefined ? undefined : num(consumable.consumeSeconds),
    animation,
    sound:
      consumable.sound && !dropsSound(consumable.sound, version)
        ? sound(consumable.sound, num)
        : undefined,
    has_consume_particles: consumable.hasConsumeParticles,
    on_consume_effects: consumable.onConsumeEffects?.map((onConsume) =>
      consumeEffect(onConsume, version, num),
    ),
  };
  return Object.fromEntries(
    Object.entries(out).filter(([, nbt]) => nbt !== undefined),
  ) as NbtInput;
}
