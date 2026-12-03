// Block-entity-only field encoders. Reuses entity-nbt's field vocabulary
// (field/asByte/asDoubles/asFloats/asList/asText) rather than duplicating it.
import { asText } from "../entity-nbt/fields";
import { Byte } from "../nbt";
import type { DyeColor } from "../enums";
import { LoweredValue } from "../value";
import type { NbtInput } from "../nbt";
import type { ItemValue } from "../item";

export type { FieldSpec, McVersion } from "../entity-nbt/fields";
export { field } from "../entity-nbt/fields";
/** @internal */
export {
  asByte,
  asDoubles,
  asFloats,
  asList,
  asText,
} from "../entity-nbt/fields";

/**
 * One item in a container's `Items` list. `slot` is optional so this also covers a partial
 * `block_predicate` NBT match ("holds this item somewhere"), which vanilla matches by item
 * id alone regardless of slot - omitting it renders just the stack, with no `Slot` key.
 */
export interface SlottedItem {
  readonly slot?: number;
  readonly item: ItemValue;
}
export type SlottedItems = readonly SlottedItem[];

/**
 * One item stack with its `Slot` key spliced in ahead of the stack's own keys, so the
 * stack keeps its normal 1.20.5+ components / legacy NBT split.
 * @internal
 */
export class SlottedStack extends LoweredValue {
  constructor(readonly entry: SlottedItem) {
    super();
  }
}

/**
 * A chest/dispenser/hopper/shelf `Items` list.
 * @internal
 */
export const asItems = (items: SlottedItems): NbtInput =>
  items.map((entry) => new SlottedStack(entry));

/** A sign face's `front_text`/`back_text`. */
export interface SignTextInput {
  /** Up to 4 lines of text. */
  readonly messages: readonly string[];
  /** Shown to players with the profanity filter enabled on Realms. Defaults to `messages`. */
  readonly filteredMessages?: readonly string[];
  readonly color?: DyeColor;
  readonly hasGlowingText?: boolean;
}

// Sign text switched from a JSON string per line to a text compound in 1.21.5 - same as
// `asText` for other display names.
/** @internal */
export const asSignText = (sign: SignTextInput): NbtInput => {
  const out: Record<string, NbtInput> = { messages: sign.messages.map(asText) };
  if (sign.filteredMessages)
    out.filtered_messages = sign.filteredMessages.map(asText);
  if (sign.color !== undefined) out.color = sign.color;
  if (sign.hasGlowingText !== undefined)
    out.has_glowing_text = Byte(sign.hasGlowingText ? 1 : 0);
  return out;
};

/** Decorated-pot `sherds`, 26.3+ shape (one sherd item id per side). */
export interface PotDecorationsInput {
  readonly back?: string;
  readonly left?: string;
  readonly right?: string;
  readonly front?: string;
}

/**
 * Decorated-pot `sherds`: a per-side compound on 26.3+, a list of item ids before.
 *
 * Decorated pots have no real usage in this codebase yet, so the pre-26.3 shape is
 * intentionally not modeled - falls back to whichever sides are given, in list form.
 * ponytail: pre-26.3 fidelity unverified in-game; verify against a real 1.20.x pot before
 * relying on it for an old-version target.
 * @internal
 */
export class PotDecorations extends LoweredValue {
  constructor(readonly sides: PotDecorationsInput) {
    super();
  }
}

/** @internal */
export const asPotDecorations = (decorations: PotDecorationsInput): NbtInput =>
  new PotDecorations(decorations);
