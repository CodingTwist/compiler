/**
 * Runs `onRelease` as a player the tick after they stop using an item (let go of right-click),
 * and `onPress` on the first tick they use it.
 *
 *   const release = useRelease(dp, "scope", { item: spyglass, onPress: (asPlayer) => ..., onRelease: (asPlayer) => ... });
 *   // in the pack's tick:
 *   release.tick(asServer);
 *
 * Use is seen by the `using_item` advancement, so a held use costs nothing until it ends.
 * Both run as and at the player. Needs no install.
 */
import { Selector, Trigger } from "@helix-mc/helix";
import type { Datapack, FunctionContext, Item } from "@helix-mc/helix";

export interface UseReleaseOptions {
  readonly item: Item;
  /** Runs once per press, from the use advancement. */
  onPress?(asPlayer: FunctionContext): void;
  onRelease?(asPlayer: FunctionContext): void;
}

export interface UseRelease {
  /** On players who were using the item last tick. */
  readonly using: string;
  /** Checks who `who` picks (default every player) for releases; call once per tick. */
  tick(asServer: FunctionContext, who?: () => Selector): void;
}

export function useRelease(
  dp: Datapack,
  name: string,
  opts: UseReleaseOptions,
): UseRelease {
  const using = `${name}.using`;
  // Set by every use tick; a tick without it means the player let go.
  const now = `${name}.using_now`;
  dp.event(`${name}_using`, Trigger.usingItem(opts.item), (asPlayer) => {
    // `using` comes on at the next tick, so only the first use tick lacks it.
    const press = opts.onPress;
    if (press)
      asPlayer
        .execute()
        .unlessEntity(Selector.self().tag(using))
        .unlessEntity(Selector.self().tag(now))
        .run((asPlayerPressing) => press(asPlayerPressing));
    Selector.self().tags.add(now);
  });
  const onRelease = opts.onRelease;
  const release =
    onRelease &&
    dp.createFunction(`${name}_release`).build((asPlayer) => {
      // At the player: the tick runs at world spawn, where anything summoned would sit in unticked chunks.
      asPlayer
        .execute()
        .at(Selector.self())
        .run((asPlayerHere) => onRelease(asPlayerHere));
      Selector.self().tags.remove(using);
    });

  return {
    using,
    // A factory, since a Selector changes in place.
    tick: (asServer, who = Selector.allPlayers) => {
      const released = who().tag(using).notTag(now);
      if (release)
        asServer
          .execute()
          .as(released)
          .run(() => release.run());
      else released.tags.remove(using);
      asServer
        .execute()
        .as(who().tag(now))
        .run(() => {
          Selector.self().tags.add(using);
          Selector.self().tags.remove(now);
        });
    },
  };
}
