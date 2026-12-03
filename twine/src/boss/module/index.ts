/**
 * The module a {@link BossBuilder} compiles to: phases on a state machine, abilities, a bossbar
 * and victory/defeat.
 */
import { Path, Range } from "@helix-mc/helix";
import type { Datapack, FunctionContext, FunctionRef } from "@helix-mc/helix";
import type { DatapackModule, ModuleScope } from "../../core/module.interface";
import { StateMachine } from "../../state-machine";
import type { Phase } from "../builder";
import { BossAbilities } from "./abilities";

export type { BossOpts } from "./parts";

/** The module a {@link BossBuilder} compiles to. */
export class BossModule extends BossAbilities implements DatapackModule {
  register(dp: Datapack, scope: ModuleScope): void {
    this.dp = dp;
    this.obj = dp.objective(this.name);

    // Abilities first - the phase bodies below call into them.
    const pickers = new Map<Phase, FunctionRef>();
    for (const phase of this.opts.phases) {
      if (phase.abilities.length > 0)
        pickers.set(phase, this.picker(scope, phase));
    }

    // The phase machine shares the boss's objective; its score holders don't collide.
    const sm = new StateMachine(dp.root, this.name);
    for (const phase of this.opts.phases) {
      sm.state(phase.label, {
        onEnter: (asBoss) => {
          if (phase.bar) this.styleBar(asBoss, phase.bar);
          phase.onEnter?.(asBoss);
        },
        onTick: (asBoss) => {
          phase.onTick?.(asBoss);
          const pick = pickers.get(phase);
          if (pick) this.rollAbility(asBoss, phase, pick);
        },
        onExit: phase.onExit,
      });
    }
    // Phases chain in declaration order. No `initial()`, so the fight only starts from
    // `onActivate` and can be repeated.
    for (let i = 1; i < this.opts.phases.length; i++) {
      const to = this.opts.phases[i];
      sm.transition(
        this.opts.phases[i - 1].label,
        to.label,
        this.score("hp").matches(Range.atMost(to.at!)),
      );
    }
    this.dispatch = sm.build();
    this.enterFirst = scope.fn("enter_first", (asBoss) =>
      sm.go(asBoss, this.opts.phases[0].label),
    );

    this.cleanupFn = scope.fn("cleanup", (asServer) => this.cleanup(asServer));
    this.victoryFn = scope.fn("victory", (asServer) => {
      if (this.opts.victory) this.asParticipants(asServer, this.opts.victory);
      this.cleanupFn.run();
    });
    if (this.opts.defeat) {
      const body = this.opts.defeat;
      this.defeatFn = scope.fn("defeat", (asServer) => {
        this.asParticipants(asServer, body);
        this.cleanupFn.run();
      });
    }
  }

  onActivate(asServer: FunctionContext): void {
    this.cleanupFn.run(); // a fresh fight, whatever the last one left behind
    if (this.opts.bar) {
      // ponytail: a /reload mid-fight logs one "bossbar already exists" error on the next start.
      asServer.bossbar().add(this.barId, this.opts.bar.name);
      asServer.bossbar().setMax(this.barId, 100);
      this.styleBar(asServer, this.opts.bar);
    }
    // The framework tag makes the mob findable later; `tagged` keeps the author's tags.
    asServer.summon(this.nbt.tagged(this.name), this.spawn);
    // Read max health from the mob itself, so it includes attribute modifiers.
    asServer
      .execute()
      .storeResultScore(this.score("max"))
      .run(() => this.boss.data.get(Path.Entity.Health, 1));
    this.score("live").set(1);
    asServer
      .execute()
      .as(this.boss)
      .at(asServer.self)
      .run(() => this.enterFirst.run());
  }

  onTick(asServer: FunctionContext): void {
    asServer.if(this.score("live").equal(1), (asServerLive) => {
      // One `if entity` for the whole body, so the entity scan is paid once.
      asServerLive
        .execute()
        .ifEntity(this.boss)
        .run((asServerBossAlive) => {
          this.trackParticipants(asServerBossAlive);
          this.mirrorHealth(asServerBossAlive);
          for (const phase of this.opts.phases) {
            for (const ability of phase.abilities) {
              // ponytail: decay goes negative unguarded; `matches ..0` doesn't care and cleanup
              // resets it.
              this.cooldown(phase, ability).remove(this.tickEvery, asServerBossAlive);
            }
          }
          asServerBossAlive
            .execute()
            .as(this.boss)
            .at(asServerBossAlive.self)
            .run(() => this.dispatch.run());
        });
      // Death means the entity is gone, not health 0: a 5-tick poll can miss the health-0 tick.
      asServerLive
        .execute()
        .unlessEntity(this.boss)
        .run(() => this.victoryFn.run());
    });
  }

  onDeactivate(asServer: FunctionContext): void {
    // `asServerLive == 0` here means the boss already died; players are just leaving.
    const lost = this.defeatFn ?? this.cleanupFn;
    asServer.if(this.score("live").equal(1), () => lost.run());
  }
}
