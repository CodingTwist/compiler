// The boss fight's per-poll upkeep: health mirroring, arena tracking and cleanup.
import { Path, Pos, Range, Selector, math } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type { Vec3 } from "../../core/module.interface";
import { rearmEvents } from "../../core/events";
import { triggerZones } from "../../core/regions";
import { BossParts } from "./parts";

/** Health, participants and cleanup for {@link BossModule}. */
export class BossFight extends BossParts {
  /** Mirror the mob's real health into a 0..100 percentage, and onto the bar. */
  protected mirrorHealth(asServer: FunctionContext): void {
    const hp = this.score("hp");
    asServer
      .execute()
      .storeResultScore(hp)
      .run(() => this.boss.data.get(Path.Entity.Health, 100));
    math`${hp} / ${this.score("max")}`.into(hp, asServer);
    if (this.opts.bar) {
      asServer
        .execute()
        .storeResultBossbar(this.barId, "value")
        .run((asServerBar) => hp.get(asServerBar));
    }
  }

  /**
   * Recomputes who's in the arena each poll into a tag.
   * Bossbar and loot commands need one selector, and a union of zones isn't one.
   */
  protected trackParticipants(asServer: FunctionContext): void {
    const tag = `${this.name}.p`;
    this.participants.tags.remove(tag);
    if (this.trigger.kind === "players") {
      this.trigger.selector.tags.add(tag);
    } else {
      for (const zone of triggerZones(this.trigger)) {
        if (zone.shape === "sphere") {
          asServer
            .execute()
            .positioned(Pos(...zone.center))
            .run(() =>
              Selector.allPlayers()
                .distance(Range.atMost(zone.radius))
                .tags.add(tag),
            );
        } else {
          Selector.allPlayers()
            .volume(zone.from as Vec3, zone.to as Vec3)
            .tags.add(tag);
        }
      }
    }
    if (this.opts.bar) asServer.bossbar().setPlayers(this.barId, this.participants);
  }

  /**
   * Resets the fight: no boss, no bar, no participants, cooldowns cleared, and `@On` latches
   * re-armed.
   *
   * Latches are scores that survive /reload, so without re-arming they'd block the next fight.
   */
  protected cleanup(asServer: FunctionContext): void {
    this.allBosses.kill();
    if (this.opts.bar) asServer.bossbar().remove(this.barId);
    this.score("live").set(0);
    for (const phase of this.opts.phases) {
      for (const ability of phase.abilities) this.cooldown(phase, ability).set(0);
    }
    this.participants.tags.remove(`${this.name}.p`);
    rearmEvents(asServer, this.dp, this.name, this);
  }
}
