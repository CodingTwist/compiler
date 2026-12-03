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
      (fn = dp.createFunction(`clicker_${i}`).build((asPlayer) => {
        for (const slot of [Slot.CURSOR, "container.*", Slot.OFFHAND] as const)
          asPlayer
            .execute()
            .ifItems(Selector.self(), slot, button)
            .run(() => void Selector.self().tags.add(CLICKER));
      })),
    );
  return fn;
}

/** The bodies that keep a GUI's slots in line, each run as the host's `@s` at the host. */
export interface Reconcile {
  /** Runs every tick while open. Order matters: the take check reads last tick's output before the preview rewrites it. */
  run(asHost: FunctionContext): void;
  /** Runs once as it closes: counts a take on the closing tick, then clears the preview so it can't be dropped or taken later. */
  close(asHost: FunctionContext): void;
}

/** Builds the {@link Reconcile} bodies for one GUI on one host. */
export function buildReconcile<K extends string>(
  dp: Datapack,
  gui: GuiState,
  layout: Layout,
  spec: GuiSpec<K>,
  slots: Record<K, ItemSlot>,
  host: GuiHost,
): Reconcile {
  const at = (index: number) => host.slot(Slot.container(index));
  const eject = gui.ejector(host);
  const count = gui.work.score(ScoreTarget("#count"));
  const changed = gui.work.score(ScoreTarget("#changed"));
  const ready = gui.work.score(Selector.self());

  // Pushes out whatever replaced a filler, puts the filler back and takes copies off players.
  const repair = dp.createFunction("repair").build((asHost) => {
    for (const filler of layout.fillers) {
      ejectVia(asHost, eject, filler, at(filler).lacks(spec.filler));
      at(filler).replace(spec.filler);
    }
    near().inventory.clear(spec.filler);
  });

  const presses = layout.buttons.map((btn, i) =>
    dp.createFunction(`press_${i}`).build((asHost) => {
      ejectVia(asHost, eject, btn.at);
      at(btn.at).replace(btn.button);
      near().forEach(() => markClicker(dp, btn.button, i).run(), { at: false });
      near().inventory.clear(btn.button);
      btn.onClick(asHost, host, clicker());
      Selector.allPlayers().tag(CLICKER).tags.remove(CLICKER);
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
    return dp.createFunction(`lock_${i}`).build((asHost) => {
      ejectVia(asHost, eject, sock.at, at(sock.at).has(ANY()));
      at(sock.at).replace(locked);
    });
  });

  // Shift-click fills the first empty slot, so an item can land in the wrong socket: move it
  // to an empty socket that takes it, else push it out.
  const misplaced = layout.sockets.map((sock, i) =>
    dp.createFunction(`misplaced_${i}`).build((asHost) => {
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
      const pushOut = (asHostPushing: FunctionContext) => {
        ejectVia(asHostPushing, eject, sock.at);
        here.replace(AIR());
      };
      if (moves.length) asHost.cases(moves).else(pushOut);
      else pushOut(asHost);
    }),
  );

  // A single socket keeps one and drops the rest of the stack.
  const excess = layout.sockets.map((sock, i) =>
    sock.single
      ? dp.createFunction(`excess_${i}`).build((asHost) => {
          at(sock.at).modify(gui.consumeOne);
          ejectVia(asHost, eject, sock.at);
          at(sock.at).modify(gui.keepOne);
        })
      : undefined,
  );

  const out = layout.output;
  const result = out && at(out.at);
  const take =
    out &&
    dp.createFunction("take").build((asHost) => {
      for (const sock of layout.sockets) at(sock.at).modify(gui.consumeOne);
      // A swap leaves the player's item here, and a half-take leaves the rest of the stack.
      ejectVia(asHost, eject, out.at, result!.has(ANY()));
      result!.replace(AIR());
      spec.onTake?.(asHost, host);
      ready.set(0);
    });

  // The marker keeps a copy of the result it wrote; a copy that changes nothing means untouched.
  const slotNbt = out && NbtPath("Items").where({ Slot: Byte(out.at) });
  const checkTake = (asHost: FunctionContext) => {
    if (!result || !take || !slotNbt) return;
    host.remember(asHost, slotNbt, changed);
    asHost.if(result.lacks(ANY()), () => changed.set(1));
    asHost.if(and(ready.equal(1), changed.equal(1)), () => take.run());
  };

  const close = (asHost: FunctionContext) => {
    if (!result) return;
    checkTake(asHost);
    asHost.if(and(ready.equal(1), result.has(ANY())), () =>
      result.replace(AIR()),
    );
  };

  const run = (asHost: FunctionContext) => {
    // Fillers can't stack, so a short count means one was moved.
    asHost
      .execute()
      .storeResultScore(count)
      .when(host.slot("container.*").has(spec.filler))
      .done();
    asHost.if(not(count.equal(layout.fillers.length)), () => repair.run());
    layout.buttons.forEach((btn, i) =>
      asHost.if(at(btn.at).lacks(btn.button), () => presses[i].run()),
    );
    for (const [i, sock] of layout.sockets.entries()) {
      const lock = locks[i];
      if (!lock || !sock.open || !locked) continue;
      asHost.if(and(not(sock.open), at(sock.at).lacks(locked)), () =>
        lock.run(),
      );
      asHost.if(and(sock.open, at(sock.at).has(locked)), () =>
        at(sock.at).replace(AIR()),
      );
    }
    for (const [i, sock] of layout.sockets.entries()) {
      const stray = and(
        at(sock.at).has(ANY()),
        at(sock.at).lacks(sock.accepts),
        ...(locked ? [at(sock.at).lacks(locked)] : []),
      );
      asHost.if(stray, () => misplaced[i].run());
    }
    // After every move, since a misplaced stack can land in a socket already checked.
    for (const [i, sock] of layout.sockets.entries()) {
      const trim = excess[i];
      if (trim) asHost.if(at(sock.at).has(STACKED()), () => trim.run());
    }
    if (!out || !result || !take || !slotNbt) return;

    checkTake(asHost);
    ejectVia(
      asHost,
      eject,
      out.at,
      and(not(ready.equal(1)), result.has(ANY())),
    );

    result.replace(AIR());
    spec.preview?.(asHost, slots, host);
    asHost.execute().storeSuccessScore(ready).when(result.has(ANY())).done();
    host.remember(asHost, slotNbt);
  };
  return { run, close };
}
