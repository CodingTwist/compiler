# Smite wand

Right-click a custom stick to fire a ray that stops at the first block or undead mob, then damages undead near the impact, with a cooldown.

| Technique           | Where                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| Advancement event   | `main.ts`: `dp.event` + `Trigger.usingItem`, no tick polling                                            |
| Usable custom item  | `wand.ts`: `consumable` makes the stick usable; `customData` + `matchByData` stop plain sticks matching |
| Raycast loop        | `cast.ts`: `asCaller.while` steps half a block forward from the eyes; `.else` runs at the hit point     |
| Per-player cooldown | `main.ts`: `cooldown.countDown()` in tick; the event checks it before casting                           |

```ts compile
import { Selector, Trigger, text, Color, Component } from "@helix-mc/helix";
import { dp } from "./pack";
import { wand } from "./wand";
import { cast } from "./cast";

const cooldown = dp.objective("wand_cd").score(Selector.self());

dp.event("use_wand", Trigger.usingItem(wand), (asPlayer) => {
  asPlayer
    .if(cooldown.greaterThan(0), (asCallerIf) =>
      asCallerIf
        .title()
        .actionbar(
          Selector.self(),
          Component(text("Recharging...").color(Color.GRAY)),
        ),
    )
    .else(() => {
      cooldown.set(30);
      cast.run();
    });
});

dp.tick(() => {
  Selector.allPlayers().forEach(() => cooldown.countDown());
});
// @filename: pack.ts
import { Datapack, v26_3 } from "@helix-mc/helix";

export const dp = new Datapack("wand", v26_3);
// @filename: wand.ts
import { Selector, Item, ItemUseAnimation, text, Color } from "@helix-mc/helix";
import { dp } from "./pack";

// A long use time, so holding right-click keeps the wand in use.
export const wand = Item.STICK.named(
  text("Smite Wand").color(Color.LIGHT_PURPLE),
)
  .lore("Right-click to cast")
  .consumable({
    consumeSeconds: 100000,
    animation: ItemUseAnimation.BOW,
    hasConsumeParticles: false,
  })
  .customData({ smite_wand: true })
  .matchByData();

dp.public("give").build((asCaller) => asCaller.self.inventory.give(wand));
// @filename: cast.ts
import {
  Selector,
  Detect,
  Pos,
  Block,
  BLOCK_TAGS,
  EntityAnchor,
  EntityType,
  ENTITY_TYPE_TAGS,
  Particle,
  Range,
  Dust,
  and,
} from "@helix-mc/helix";
import { dp } from "./pack";

const undead = EntityType.tag(ENTITY_TYPE_TAGS.UNDEAD);

// Step forward through air until the ray reaches a block or an undead mob (24 blocks max).
export const cast = dp.createFunction("cast").build((asCaller) => {
  const inAir = Detect.block(Pos.here(), Block.tag(BLOCK_TAGS.AIR));
  const noUndeadHere = Detect.noEntity(
    Selector.allEntities().type(undead).distance(Range.atMost(1)),
  );

  asCaller
    .execute()
    .anchored(EntityAnchor.EYES)
    .positioned(Pos.local(0, 0, 0))
    .run((asCallerThere) => {
      asCallerThere
        .while(
          and(inAir, noUndeadHere),
          (step) => step.particle(Dust(0xff55ff, 0.8), { count: 1 }),
          { advance: (chain) => chain.positioned(Pos.local(0, 0, 0.5)), max: 48 },
        )
        .else((hit) => {
          hit.particle(Particle.EXPLOSION, { count: 1 });
          Selector.allEntities()
            .type(undead)
            .distance(Range.atMost(2))
            .forEach(() => {
              Selector.self().health.damage(8);
            });
        });
    });
});
```

::: tip Try it
Run `/function wand:give`, then hold right-click.
:::
