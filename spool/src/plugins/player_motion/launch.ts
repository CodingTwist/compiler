import {
  Gamemode,
  Item,
  Slot,
  Enchantment,
  Range,
  SoundEvent,
  math,
  Detect,
} from "@helix-mc/helix";
import type { PlayerMotionInternals } from "./context";

/**
 * Launch functions: `main` (apply the saddle and trigger with a gamemode swap), `reset`,
 * `use_previous` (replay a cached vector) and `handle_polar/global` (straight-up case).
 */
export function defineLaunch(internals: PlayerMotionInternals): void {
  const {
    ns,
    self,
    fLaunchMain,
    fReset,
    fUsePrevious,
    fPolarGlobal,
    fStoreX,
    fStoreY,
    fStoreZ,
    gamemodeScore,
    dummyScore,
    work,
    sustain,
    prevLocal,
    fallingCreative,
  } = internals;

  // --- launch/main -------------------------------------------------
  fLaunchMain.build((asPlayer) => {
    // Apply the dummy saddle carrying the apply_impulse enchantment.
    const saddle = Item.SADDLE.set("equippable", {
      slot: "saddle",
      equipSound: SoundEvent.SILENT,
    }).enchant(Enchantment(`${ns}:internal/apply_impulse`), 1);
    self().slot(Slot.SADDLE).replace(saddle);

    fStoreX.run();
    fStoreY.run();
    fStoreZ.run();

    // Sustained callers skip the gamemode swap. `return run` clears the flag and returns in
    // one command.
    asPlayer.if(Detect.score(sustain, new Range(1, 1)), (asPlayerSustained) =>
      asPlayerSustained.returnRun(() => sustain.set(0)),
    );

    // Trigger location_changed by a gamemode swap, then restore the gamemode.
    asPlayer.if(Detect.entity(self().inGamemode(Gamemode.SURVIVAL)), () =>
      gamemodeScore("#mode").set(2),
    );
    asPlayer.if(Detect.entity(self().inGamemode(Gamemode.ADVENTURE)), () =>
      gamemodeScore("#mode").set(3),
    );
    asPlayer.if(Detect.score(gamemodeScore("#mode"), new Range(2, 3)), () =>
      self().gamemode.set(Gamemode.SPECTATOR),
    );
    asPlayer
      .execute()
      .ifScoreMatches(gamemodeScore("#mode"), new Range(2, 2))
      .storeSuccessScore(gamemodeScore("#mode"))
      .run((asPlayerWasSurvival) =>
        asPlayerWasSurvival.returnRun(() =>
          self().gamemode.set(Gamemode.SURVIVAL),
        ),
      );
    asPlayer
      .execute()
      .ifScoreMatches(gamemodeScore("#mode"), new Range(3, 3))
      .storeSuccessScore(gamemodeScore("#mode"))
      .run((asPlayerWasAdventure) =>
        asPlayerWasAdventure.returnRun(() =>
          self().gamemode.set(Gamemode.ADVENTURE),
        ),
      );

    // Creative players: pick spectator or (when falling) adventure for the swap.
    gamemodeScore("#falling").set(0);
    asPlayer
      .execute()
      .ifPredicate(fallingCreative)
      .storeSuccessScore(gamemodeScore("#falling"))
      .run(() => self().gamemode.set(Gamemode.ADVENTURE));
    asPlayer.if(Detect.score(gamemodeScore("#falling"), new Range(0, 0)), () =>
      self().gamemode.set(Gamemode.SPECTATOR),
    );

    asPlayer.returnRun(() => self().gamemode.set(Gamemode.CREATIVE));
  });

  // --- launch/reset ------------------------------------------------
  fReset.build(() => {
    self().slot(Slot.SADDLE).replace(Item.AIR);
  });

  // --- launch/use_previous (reuse cached local vector) -------------
  fUsePrevious.build((asPlayer) => {
    work.assign(prevLocal);
    asPlayer.returnRun(() => fLaunchMain.run());
  });

  // --- launch/handle_polar/global (pure scoreboard) ----------------
  fPolarGlobal.build((asPlayer) => {
    asPlayer
      .execute()
      .ifScoreMatches(work.x, new Range(0, 0))
      .ifScoreMatches(work.y, new Range(0, 0))
      .run((asPlayerNoXY) => asPlayerNoXY.returnRun(() => fLaunchMain.run()));
    work.y.swap(work.z);
    // Stored on its own chain: a multi-command negation runs as a function, whose success
    // `store success` can't rely on.
    const within90 = dummyScore("#y_abs_within_90");
    asPlayer
      .execute()
      .storeSuccessScore(within90)
      .ifEntity(self().yRotation(new Range(90, -90)))
      .done();
    asPlayer.if(Detect.score(within90, new Range(1, 1)), () =>
      math`-${work.x}`.into(work.x),
    );
    asPlayer.if(Detect.score(within90, new Range(0, 0)), () =>
      math`-${work.y}`.into(work.y),
    );
    asPlayer.returnRun(() => fLaunchMain.run());
  });
}
