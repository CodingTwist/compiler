import type { Item } from "@helix-mc/helix";
import type {
  ButtonSlot,
  GuiSlot,
  GuiSpec,
  OutputSlot,
  SocketSlot,
} from "./types";

/** A barrel has 27 slots. */
const SIZE = 27;

/** A spec's slots sorted by role, with every unnamed slot filled. */
export interface Layout {
  readonly fillers: number[];
  readonly sockets: SocketSlot[];
  readonly buttons: ButtonSlot[];
  readonly output?: OutputSlot;
  /** The slot whose filler marks a barrel as this GUI. */
  readonly idSlot: number;
}

const isOutput = (slot: GuiSlot): slot is OutputSlot => "output" in slot;
const isButton = (slot: GuiSlot): slot is ButtonSlot => "button" in slot;

/** Sorts `spec.slots` by role. Throws on a slot outside 0-26, overlapping slots or two outputs. */
export function resolveLayout<K extends string>(
  name: string,
  spec: GuiSpec<K>,
): Layout {
  const used = new Set<number>();
  const sockets: SocketSlot[] = [];
  const buttons: ButtonSlot[] = [];
  let output: OutputSlot | undefined;

  for (const [key, slot] of Object.entries<GuiSlot>(spec.slots)) {
    if (!Number.isInteger(slot.at) || slot.at < 0 || slot.at >= SIZE)
      throw new Error(
        `gui "${name}": slot "${key}" at ${slot.at} is outside 0-${SIZE - 1}`,
      );
    if (used.has(slot.at))
      throw new Error(
        `gui "${name}": slot "${key}" at ${slot.at} overlaps another slot`,
      );
    used.add(slot.at);
    if (isOutput(slot)) {
      if (output)
        throw new Error(`gui "${name}": only one output slot is allowed`);
      output = slot;
    } else if (isButton(slot)) buttons.push(slot);
    else sockets.push(slot);
  }

  const fillers = [...Array(SIZE).keys()].filter((index) => !used.has(index));
  if (!fillers.length)
    throw new Error(`gui "${name}": needs at least one filler slot`);
  return { fillers, sockets, buttons, output, idSlot: fillers[0] };
}

/** A placed barrel's contents: filler in every filler slot, each button in its slot. */
export function placerContents(
  layout: Layout,
  filler: Item,
): Record<number, Item> {
  const out: Record<number, Item> = {};
  for (const slot of layout.fillers) out[slot] = filler;
  for (const button of layout.buttons) out[button.at] = button.button;
  return out;
}

/**
 * `layout` for editing a held item: the shown socket leaves the sockets, output and buttons become
 * filler, and `extra` (the carried menu's own slots) take filler slots. Throws if one can't.
 */
export function editLayout(
  layout: Layout,
  showAt: number,
  extra: (SocketSlot | ButtonSlot)[] = [],
): Layout {
  const freed = [
    ...layout.buttons.map((button) => button.at),
    ...(layout.output ? [layout.output.at] : []),
  ];
  const fillers = [...layout.fillers, ...freed];
  for (const slot of extra)
    if (!fillers.includes(slot.at) || slot.at === layout.idSlot)
      throw new Error(`gui carry: slot at ${slot.at} is taken`);
  const taken = new Set(extra.map((slot) => slot.at));
  return {
    fillers: fillers.filter((index) => !taken.has(index)).sort((low, high) => low - high),
    sockets: [
      ...layout.sockets.filter((sock) => sock.at !== showAt),
      ...extra.filter((slot) => !isButton(slot)),
    ] as SocketSlot[],
    buttons: extra.filter(isButton),
    idSlot: layout.idSlot,
  };
}
