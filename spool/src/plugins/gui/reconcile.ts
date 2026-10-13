import { Byte, Item, NbtPath, Range, ScoreTarget, Selector, Slot } from "helix";
import type { Datapack, FunctionContext, ItemSlot } from "helix";
import type { GuiState } from "./context";
import { ejectVia } from "./eject";
import type { GuiHost } from "./host";
import type { Layout } from "./layout";
import type { GuiSpec } from "./types";

const at = (n: number) => Slot.container(n);
const ANY = () => Item("*");
const AIR = () => Item("minecraft:air");
const near = () => Selector.allPlayers().distance(Range.atMost(8));

/**
 * Builds the body that keeps an open GUI's slots in line, run as the host's `@s` at the host.
 *
 * Order matters: the take check reads last tick's output before the preview rewrites it.
 */
export function buildReconcile<K extends string>(
  dp: Datapack,
  s: GuiState,
  layout: Layout,
  spec: GuiSpec<K>,
  slots: Record<K, ItemSlot>,
  host: GuiHost,
): (ctx: FunctionContext) => void {
  const eject = s.ejector(host);
  const count = s.work.score(ScoreTarget("#count"));
  const changed = s.work.score(ScoreTarget("#changed"));
  const ready = s.work.score(Selector.self());

  // Pushes out whatever replaced a filler, puts the filler back and takes copies off players.
  const repair = dp.createFunction("repair").build((ctx) => {
    for (const n of layout.fillers) {
      ejectVia(eject, host.unlessItems(ctx.execute(), at(n), spec.filler), n);
      host.set(ctx, at(n), spec.filler);
    }
    ctx.clear(near(), spec.filler);
  });

  const presses = layout.buttons.map((btn, i) =>
    dp.createFunction(`press_${i}`).build((ctx) => {
      ejectVia(eject, ctx.execute(), btn.at);
      host.set(ctx, at(btn.at), btn.button);
      ctx.clear(near(), btn.button);
      btn.onClick(ctx, host);
    }),
  );

  // Shift-click fills the first empty slot, so an item can land in the wrong socket: move it
  // to an empty socket that takes it, else push it out.
  const misplaced = layout.sockets.map((sock, i) =>
    dp.createFunction(`misplaced_${i}`).build((ctx) => {
      for (const other of layout.sockets) {
        if (other === sock) continue;
        host
          .unlessItems(host.ifItems(ctx.execute(), at(sock.at), other.accepts), at(other.at), ANY())
          .run((b) => b.returnRun((r) => {
            host.copy(r, at(other.at), at(sock.at));
            host.set(r, at(sock.at), AIR());
          }));
      }
      ejectVia(eject, ctx.execute(), sock.at);
      host.set(ctx, at(sock.at), AIR());
    }),
  );

  const out = layout.output;
  const take = out && dp.createFunction("take").build((ctx) => {
    for (const sock of layout.sockets) host.modify(ctx, at(sock.at), s.consumeOne);
    // A swap leaves the player's item here, and a half-take leaves the rest of the stack.
    ejectVia(eject, host.ifItems(ctx.execute(), at(out.at), ANY()), out.at);
    host.set(ctx, at(out.at), AIR());
    spec.onTake?.(ctx, host);
    ready.set(0);
  });

  return (ctx) => {
    // Fillers can't stack, so a short count means one was moved.
    host.ifItems(ctx.execute().storeResultScore(count), "container.*", spec.filler).done();
    ctx.execute().unlessScoreMatches(count, Range.exactly(layout.fillers.length)).run((b) => b.call(repair));
    layout.buttons.forEach((btn, i) =>
      host.unlessItems(ctx.execute(), at(btn.at), btn.button).run((b) => b.call(presses[i])),
    );
    for (const [i, sock] of layout.sockets.entries()) {
      host.unlessItems(host.ifItems(ctx.execute(), at(sock.at), ANY()), at(sock.at), sock.accepts).run((b) => b.call(misplaced[i]));
    }
    if (!out || !take) return;

    // The marker keeps a copy of the result it wrote; a copy that changes nothing means untouched.
    const slotNbt = NbtPath("Items").where({ Slot: Byte(out.at) });
    host.remember(ctx, slotNbt, changed);
    host.unlessItems(ctx.execute(), at(out.at), ANY()).run(() => void changed.set(1));
    ctx.execute().ifScoreMatches(ready, Range.exactly(1)).ifScoreMatches(changed, Range.exactly(1)).run((b) => b.call(take));
    const foreign = () => host.ifItems(ctx.execute().unlessScoreMatches(ready, Range.exactly(1)), at(out.at), ANY());
    ejectVia(eject, foreign(), out.at);

    host.set(ctx, at(out.at), AIR());
    spec.preview?.(ctx, slots, host);
    host.ifItems(ctx.execute().storeSuccessScore(ready), at(out.at), ANY()).done();
    host.remember(ctx, slotNbt);
  };
}
