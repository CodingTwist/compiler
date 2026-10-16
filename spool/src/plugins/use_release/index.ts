/**
 * Runs `onRelease` as a player the tick after they stop using an item (let go of right-click).
 *
 *   const release = useRelease(dp, "scope", { item: spyglass, onRelease: (ctx) => ... });
 *   // in the pack's tick:
 *   release.tick(ctx);
 *
 * Use is seen by the `using_item` advancement, so a held use costs nothing until it ends.
 * `onRelease` runs as and at the player. Needs no install.
 */
import { Selector, Trigger } from "helix";
import type { Datapack, FunctionContext, Item } from "helix";

export interface UseReleaseOptions {
  readonly item: Item;
  onRelease(ctx: FunctionContext): void;
}

export interface UseRelease {
  /** On players who were using the item last tick. */
  readonly using: string;
  /** Checks for releases; call once per tick. */
  tick(ctx: FunctionContext): void;
}

export function useRelease(dp: Datapack, name: string, opts: UseReleaseOptions): UseRelease {
  const using = `${name}.using`;
  // Set by every use tick; a tick without it means the player let go.
  const now = `${name}.using_now`;
  dp.event(`${name}_using`, Trigger.usingItem(opts.item), (ctx) => ctx.tag().add(Selector.self(), now));
  const release = dp.createFunction(`${name}_release`).build((ctx) => {
    // At the player: the tick runs at world spawn, where anything summoned would sit in unticked chunks.
    ctx.execute().at(Selector.self()).run((b) => opts.onRelease(b));
    ctx.tag().remove(Selector.self(), using);
  });

  return {
    using,
    tick: (ctx) => {
      ctx.execute().as(Selector.allPlayers().tag(using).notTag(now)).run((b) => b.call(release));
      ctx.execute().as(Selector.allPlayers().tag(now)).run((b) => {
        b.tag().add(Selector.self(), using);
        b.tag().remove(Selector.self(), now);
      });
    },
  };
}
