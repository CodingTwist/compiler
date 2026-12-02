import {
  and,
  Byte,
  Item,
  NbtPath,
  not,
  Range,
  ScoreTarget,
  Selector,
  Slot,
} from "@helix-mc/helix";
import type {
  Condition,
  Datapack,
  FunctionContext,
  FunctionRef,
  ItemSlot,
} from "@helix-mc/helix";
import type { GuiState } from "./context";
import { ejectVia } from "./eject";
import type { GuiHost } from "./host";
import type { Layout } from "./layout";
import type { GuiSpec } from "./types";

const ANY = () => Item.ANY;
const AIR = () => Item.AIR;
const STACKED = () => Item.ANY.subPredicate("count", { min: 2 });
const near = () => Selector.allPlayers().distance(Range.atMost(8));
/** Tags the player who took a button, while its `onClick` runs. */
const CLICKER = "gui.clicker";
const clicker = () => Selector.allPlayers().tag(CLICKER).limit(1);
/** Each button's clicker check, shared by its barrel and its cart. */
const clickerChecks = new WeakMap<Item, FunctionRef>();

/** Run as each nearby player: tags `@s` if it holds `button`, since clicking takes it. */
function markClicker(dp: Datapack, button: Item, i: number): FunctionRef {
  let fn = clickerChecks.get(button);
  if (!fn)
    clickerChecks.set(
      button,
      (fn = dp.createFunction(`clicker_${i}`).build((ctx) => {
        for (const slot of [Slot.CURSOR, "container.*", Slot.OFFHAND] as const)
          ctx
            .execute()
            .ifItems(Selector.self(), slot, button)
            .run((b) => void b.tag().add(Selector.self(), CLICKER));
      })),
    );
  return fn;
}

/** The bodies that keep a GUI's slots in line, each run as the host's `@s` at the host. */
export interface Reconcile {
  /** Runs every tick while open. Order matters: the take check reads last tick's output before the preview rewrites it. */
  run(ctx: FunctionContext): void;
  /** Runs once as it closes: counts a take on the closing tick, then clears the preview so it can't be dropped or taken later. */
  close(ctx: FunctionContext): void;
}

/** Builds the {@link Reconcile} bodies for one GUI on one host. */
export function buildReconcile<K extends string>(
  dp: Datapack,
  s: GuiState,
  layout: Layout,
  spec: GuiSpec<K>,
  slots: Record<K, ItemSlot>,
  host: GuiHost,
): Reconcile {
  const at = (n: number) => host.slot(Slot.container(n));
  const eject = s.ejector(host);
  const count = s.work.score(ScoreTarget("#count"));
  const changed = s.work.score(ScoreTarget("#changed"));
  const ready = s.work.score(Selector.self());

  // Pushes out whatever replaced a filler, puts the filler back and takes copies off players.
  const repair = dp.createFunction("repair").build((ctx) => {
    for (const n of layout.fillers) {
      ejectVia(ctx, eject, n, at(n).lacks(spec.filler));
      at(n).replace(spec.filler);
    }
    near().inventory.clear(spec.filler);
  });

  const presses = layout.buttons.map((btn, i) =>
    dp.createFunction(`press_${i}`).build((ctx) => {
      ejectVia(ctx, eject, btn.at);
      at(btn.at).replace(btn.button);
      ctx
        .execute()
        .as(near())
        .run((b) => b.call(markClicker(dp, btn.button, i)));
      near().inventory.clear(btn.button);
      btn.onClick(ctx, host, clicker());
      ctx.tag().remove(Selector.allPlayers().tag(CLICKER), CLICKER);
    }),
  );

  // A socket that isn't open holds the locked item; anything put there goes back out.
  const locked = spec.locked;
  const locks = layout.sockets.map((sock, i) => {
    if (!sock.open) return undefined;
    if (!locked)
      throw new Error(
        `gui: the socket at ${sock.at} has \`open\`, so the gui needs a \`locked\` item`,
      );
    return dp.createFunction(`lock_${i}`).build((ctx) => {
      ejectVia(ctx, eject, sock.at, at(sock.at).has(ANY()));
      at(sock.at).replace(locked);
    });
  });

  // Shift-click fills the first empty slot, so an item can land in the wrong socket: move it
  // to an empty socket that takes it, else push it out.
  const misplaced = layout.sockets.map((sock, i) =>
    dp.createFunction(`misplaced_${i}`).build((ctx) => {
      const here = at(sock.at);
      const moves = layout.sockets
        .filter((other) => other !== sock)
        .map((other): [Condition, () => void] => [
          and(here.has(other.accepts), at(other.at).lacks(ANY())),
          () => {
            at(other.at).replace(here);
            here.replace(AIR());
          },
        ]);
      const pushOut = (c: FunctionContext) => {
        ejectVia(c, eject, sock.at);
        here.replace(AIR());
      };
      if (moves.length) ctx.cases(moves).else(pushOut);
      else pushOut(ctx);
    }),
  );

  // A single socket keeps one and drops the rest of the stack.
  const excess = layout.sockets.map((sock, i) =>
    sock.single
      ? dp.createFunction(`excess_${i}`).build((ctx) => {
          at(sock.at).modify(s.consumeOne);
          ejectVia(ctx, eject, sock.at);
          at(sock.at).modify(s.keepOne);
        })
      : undefined,
  );

  const out = layout.output;
  const result = out && at(out.at);
  const take =
    out &&
    dp.createFunction("take").build((ctx) => {
      for (const sock of layout.sockets) at(sock.at).modify(s.consumeOne);
      // A swap leaves the player's item here, and a half-take leaves the rest of the stack.
      ejectVia(ctx, eject, out.at, result!.has(ANY()));
      result!.replace(AIR());
      spec.onTake?.(ctx, host);
      ready.set(0);
    });

  // The marker keeps a copy of the result it wrote; a copy that changes nothing means untouched.
  const slotNbt = out && NbtPath("Items").where({ Slot: Byte(out.at) });
  const checkTake = (ctx: FunctionContext) => {
    if (!result || !take || !slotNbt) return;
    host.remember(ctx, slotNbt, changed);
    ctx.if(result.lacks(ANY()), () => changed.set(1));
    ctx.if(and(ready.equal(1), changed.equal(1)), (c) => c.call(take));
  };

  const close = (ctx: FunctionContext) => {
    if (!result) return;
    checkTake(ctx);
    ctx.if(and(ready.equal(1), result.has(ANY())), () => result.replace(AIR()));
  };

  const run = (ctx: FunctionContext) => {
    // Fillers can't stack, so a short count means one was moved.
    ctx
      .execute()
      .storeResultScore(count)
      .when(host.slot("container.*").has(spec.filler))
      .done();
    ctx.if(not(count.equal(layout.fillers.length)), (c) => c.call(repair));
    layout.buttons.forEach((btn, i) =>
      ctx.if(at(btn.at).lacks(btn.button), (c) => c.call(presses[i])),
    );
    for (const [i, sock] of layout.sockets.entries()) {
      const lock = locks[i];
      if (!lock || !sock.open || !locked) continue;
      ctx.if(and(not(sock.open), at(sock.at).lacks(locked)), (c) =>
        c.call(lock),
      );
      ctx.if(and(sock.open, at(sock.at).has(locked)), () =>
        at(sock.at).replace(AIR()),
      );
    }
    for (const [i, sock] of layout.sockets.entries()) {
      const stray = and(
        at(sock.at).has(ANY()),
        at(sock.at).lacks(sock.accepts),
        ...(locked ? [at(sock.at).lacks(locked)] : []),
      );
      ctx.if(stray, (c) => c.call(misplaced[i]));
    }
    // After every move, since a misplaced stack can land in a socket already checked.
    for (const [i, sock] of layout.sockets.entries()) {
      const trim = excess[i];
      if (trim) ctx.if(at(sock.at).has(STACKED()), (c) => c.call(trim));
    }
    if (!out || !result || !take || !slotNbt) return;

    checkTake(ctx);
    ejectVia(ctx, eject, out.at, and(not(ready.equal(1)), result.has(ANY())));

    result.replace(AIR());
    spec.preview?.(ctx, slots, host);
    ctx.execute().storeSuccessScore(ready).when(result.has(ANY())).done();
    host.remember(ctx, slotNbt);
  };
  return { run, close };
}
